import { and, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  businesses,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import {
  assertRequestPermission,
} from "./access";
import { authenticatedEmailFromRequest } from "./runtime";
import { normalizedPlan, personalModeFor } from "./entitlements";
import type {
  WorkspaceInvitation,
  WorkspaceMember,
  WorkspaceRole,
} from "./types";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const cleanEmail = (value: unknown) => String(value || "").trim().toLowerCase();
const memberRoles = new Set<WorkspaceRole>(["admin", "member", "viewer"]);
const teamSeatLimits = {
  personal: null,
  trial: 1,
  starter: 1,
  pro: 3,
  agency: 15,
  custom: null,
} as const;

async function teamSeatLimit(workspaceId: string, ownerEmail: string) {
  const workspace = await getDb().query.workspaces.findFirst({
    where: eq(workspaces.id, workspaceId),
  });
  const plan = personalModeFor(ownerEmail)
    ? "personal"
    : normalizedPlan(workspace?.plan || "trial");
  return { plan, limit: teamSeatLimits[plan] };
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function rawToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function scopeFromJson(value: string): "all" | string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    const values = parsed.map(String).filter(Boolean);
    return values.includes("*") ? "all" : Array.from(new Set(values));
  } catch {
    return [];
  }
}

function scopeJson(role: WorkspaceRole, businessIds: unknown) {
  if (role === "admin") return '["*"]';
  const values = Array.isArray(businessIds)
    ? Array.from(new Set(businessIds.map(String).map((item) => item.trim()).filter(Boolean)))
    : [];
  return JSON.stringify(values.length ? values : ["*"]);
}

async function validateBusinessScope(workspaceId: string, value: string) {
  const parsed = scopeFromJson(value);
  if (parsed === "all") return;
  const rows = parsed.length
    ? await getDb()
        .select({ id: businesses.id })
        .from(businesses)
        .where(
          and(
            eq(businesses.workspaceId, workspaceId),
            inArray(businesses.id, parsed),
          ),
        )
    : [];
  if (rows.length !== parsed.length) {
    throw new Error("One or more assigned businesses are outside this workspace.");
  }
}

const serializeMember = (
  row: typeof workspaceMembers.$inferSelect,
): WorkspaceMember => ({
  ...row,
  role: row.role as WorkspaceRole,
  status: row.status as WorkspaceMember["status"],
  businessScope: scopeFromJson(row.businessScopeJson),
});

const serializeInvitation = (
  row: typeof workspaceInvitations.$inferSelect,
): WorkspaceInvitation => ({
  id: row.id,
  workspaceId: row.workspaceId,
  email: row.email,
  role: row.role as WorkspaceInvitation["role"],
  businessScope: scopeFromJson(row.businessScopeJson),
  status: row.status as WorkspaceInvitation["status"],
  invitedBy: row.invitedBy,
  expiresAt: row.expiresAt,
  acceptedAt: row.acceptedAt,
  revokedAt: row.revokedAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export async function listWorkspaceTeam(request: Request) {
  const access = await assertRequestPermission(request, "manage-team");
  if (!access.workspaceId) {
    throw new Error("Load the workspace before managing team access.");
  }
  const timestamp = now();
  await getDb()
    .update(workspaceInvitations)
    .set({ status: "expired", updatedAt: timestamp })
    .where(
      and(
        eq(workspaceInvitations.workspaceId, access.workspaceId),
        eq(workspaceInvitations.status, "pending"),
        lt(workspaceInvitations.expiresAt, timestamp),
      ),
    );
  const [members, invitations] = await Promise.all([
    getDb()
      .select()
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, access.workspaceId))
      .orderBy(desc(workspaceMembers.createdAt)),
    getDb()
      .select()
      .from(workspaceInvitations)
      .where(eq(workspaceInvitations.workspaceId, access.workspaceId))
      .orderBy(desc(workspaceInvitations.createdAt))
      .limit(50),
  ]);
  const seats = await teamSeatLimit(access.workspaceId, access.ownerEmail);
  const currentTime = Date.now();
  return {
    members: members.map(serializeMember),
    invitations: invitations.map((row) =>
      serializeInvitation({
        ...row,
        status:
          row.status === "pending" && new Date(row.expiresAt).getTime() < currentTime
            ? "expired"
            : row.status,
      }),
    ),
    seatPlan: seats.plan,
    seatLimit: seats.limit,
  };
}

export async function createWorkspaceInvitation(
  request: Request,
  input: {
    email?: unknown;
    role?: unknown;
    businessIds?: unknown;
  },
) {
  const access = await assertRequestPermission(request, "manage-team");
  if (!access.workspaceId) throw new Error("Workspace is not initialized.");
  const email = cleanEmail(input.email);
  const role = String(input.role || "member") as WorkspaceRole;
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Enter a valid team email.");
  if (!memberRoles.has(role)) throw new Error("Choose admin, member or viewer.");
  if (email === access.ownerEmail) throw new Error("The workspace owner already has access.");
  if (access.role === "admin" && role === "admin") {
    throw new Error("Only the workspace owner can invite another admin.");
  }
  const businessScopeJson = scopeJson(role, input.businessIds);
  await validateBusinessScope(access.workspaceId, businessScopeJson);
  const [activeMembers, pendingInvitations, seats] = await Promise.all([
    getDb()
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, access.workspaceId),
          eq(workspaceMembers.status, "active"),
        ),
      ),
    getDb()
      .select({ id: workspaceInvitations.id })
      .from(workspaceInvitations)
      .where(
        and(
          eq(workspaceInvitations.workspaceId, access.workspaceId),
          eq(workspaceInvitations.status, "pending"),
          gte(workspaceInvitations.expiresAt, now()),
        ),
      ),
    teamSeatLimit(access.workspaceId, access.ownerEmail),
  ]);
  if (
    seats.limit !== null &&
    activeMembers.length + pendingInvitations.length >= seats.limit
  ) {
    throw new Error(
      `${seats.plan} includes ${seats.limit} team seat${seats.limit === 1 ? "" : "s"}. Upgrade the workspace before inviting another person.`,
    );
  }
  const existingMember = await getDb().query.workspaceMembers.findFirst({
    where: and(
      eq(workspaceMembers.workspaceId, access.workspaceId),
      eq(workspaceMembers.email, email),
    ),
  });
  if (existingMember?.status === "active") {
    throw new Error("This person is already an active workspace member.");
  }
  const token = rawToken();
  const timestamp = now();
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  await getDb()
    .update(workspaceInvitations)
    .set({ status: "revoked", revokedAt: timestamp, updatedAt: timestamp })
    .where(
      and(
        eq(workspaceInvitations.workspaceId, access.workspaceId),
        eq(workspaceInvitations.email, email),
        eq(workspaceInvitations.status, "pending"),
      ),
    );
  const invitationId = id("invite");
  await getDb().insert(workspaceInvitations).values({
    id: invitationId,
    workspaceId: access.workspaceId,
    email,
    role,
    businessScopeJson,
    tokenHash: await sha256(token),
    status: "pending",
    invitedBy: access.memberEmail,
    expiresAt,
    updatedAt: timestamp,
  });
  await getDb().insert(activityEvents).values({
    id: id("evt"),
    workspaceId: access.workspaceId,
    businessId: null,
    actor: access.memberEmail,
    action: "workspace-invitation-created",
    detail: `${email} invited as ${role}; the link expires in 7 days.`,
  });
  return {
    invitationId,
    email,
    expiresAt,
    url: `${new URL(request.url).origin}/invite/${token}`,
  };
}

export async function updateWorkspaceMember(
  request: Request,
  input: {
    memberId?: unknown;
    role?: unknown;
    businessIds?: unknown;
    status?: unknown;
  },
) {
  const access = await assertRequestPermission(request, "manage-team");
  if (!access.workspaceId) throw new Error("Workspace is not initialized.");
  const memberId = String(input.memberId || "");
  const member = await getDb().query.workspaceMembers.findFirst({
    where: and(
      eq(workspaceMembers.id, memberId),
      eq(workspaceMembers.workspaceId, access.workspaceId),
    ),
  });
  if (!member) throw new Error("Workspace member was not found.");
  if (member.email === access.ownerEmail || member.role === "owner") {
    throw new Error("The workspace owner role cannot be changed or suspended.");
  }
  if (access.role === "admin" && member.role === "admin") {
    throw new Error("Only the owner can change another admin.");
  }
  const role = String(input.role || member.role) as WorkspaceRole;
  if (!memberRoles.has(role)) throw new Error("Choose admin, member or viewer.");
  if (access.role === "admin" && role === "admin") {
    throw new Error("Only the owner can grant admin access.");
  }
  const status = input.status === "suspended" ? "suspended" : "active";
  const businessScopeJson = scopeJson(role, input.businessIds);
  await validateBusinessScope(access.workspaceId, businessScopeJson);
  await getDb()
    .update(workspaceMembers)
    .set({ role, status, businessScopeJson, updatedAt: now() })
    .where(eq(workspaceMembers.id, member.id));
  await getDb().insert(activityEvents).values({
    id: id("evt"),
    workspaceId: access.workspaceId,
    businessId: null,
    actor: access.memberEmail,
    action: "workspace-member-updated",
    detail: `${member.email} updated to ${role} (${status}).`,
  });
}

export async function revokeWorkspaceAccess(
  request: Request,
  input: { memberId?: unknown; invitationId?: unknown },
) {
  const access = await assertRequestPermission(request, "manage-team");
  if (!access.workspaceId) throw new Error("Workspace is not initialized.");
  const timestamp = now();
  if (input.invitationId) {
    await getDb()
      .update(workspaceInvitations)
      .set({ status: "revoked", revokedAt: timestamp, updatedAt: timestamp })
      .where(
        and(
          eq(workspaceInvitations.id, String(input.invitationId)),
          eq(workspaceInvitations.workspaceId, access.workspaceId),
        ),
      );
    return;
  }
  const member = await getDb().query.workspaceMembers.findFirst({
    where: and(
      eq(workspaceMembers.id, String(input.memberId || "")),
      eq(workspaceMembers.workspaceId, access.workspaceId),
    ),
  });
  if (!member) throw new Error("Workspace member was not found.");
  if (member.email === access.ownerEmail || member.role === "owner") {
    throw new Error("The workspace owner cannot be removed.");
  }
  if (access.role === "admin" && member.role === "admin") {
    throw new Error("Only the owner can remove another admin.");
  }
  await getDb()
    .update(workspaceMembers)
    .set({ status: "suspended", updatedAt: timestamp })
    .where(eq(workspaceMembers.id, member.id));
}

export async function acceptWorkspaceInvitation(request: Request, token: string) {
  const email = cleanEmail(authenticatedEmailFromRequest(request));
  if (!email) throw new Error("Sign in with the invited email to continue.");
  if (!token || token.length < 32) throw new Error("Invitation link is invalid.");
  await ensureRuntimeSchema();
  const invitation = await getDb().query.workspaceInvitations.findFirst({
    where: eq(workspaceInvitations.tokenHash, await sha256(token)),
  });
  if (!invitation || invitation.status !== "pending") {
    throw new Error("This invitation is no longer active.");
  }
  if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
    await getDb()
      .update(workspaceInvitations)
      .set({ status: "expired", updatedAt: now() })
      .where(eq(workspaceInvitations.id, invitation.id));
    throw new Error("This invitation has expired.");
  }
  if (invitation.email !== email) {
    throw new Error(`This invitation was issued to ${invitation.email}.`);
  }
  const workspace = await getDb().query.workspaces.findFirst({
    where: eq(workspaces.id, invitation.workspaceId),
  });
  if (!workspace) throw new Error("The invited workspace no longer exists.");
  const timestamp = now();
  await getDb()
    .insert(workspaceMembers)
    .values({
      id: id("member"),
      workspaceId: invitation.workspaceId,
      email,
      role: invitation.role,
      businessScopeJson: invitation.businessScopeJson,
      status: "active",
      invitedBy: invitation.invitedBy,
      joinedAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: [workspaceMembers.workspaceId, workspaceMembers.email],
      set: {
        role: invitation.role,
        businessScopeJson: invitation.businessScopeJson,
        status: "active",
        invitedBy: invitation.invitedBy,
        joinedAt: timestamp,
        updatedAt: timestamp,
      },
    });
  await getDb()
    .update(workspaceInvitations)
    .set({ status: "accepted", acceptedAt: timestamp, updatedAt: timestamp })
    .where(eq(workspaceInvitations.id, invitation.id));
  await getDb().insert(activityEvents).values({
    id: id("evt"),
    workspaceId: invitation.workspaceId,
    businessId: null,
    actor: email,
    action: "workspace-invitation-accepted",
    detail: `${email} joined as ${invitation.role}.`,
  });
  return { workspaceId: invitation.workspaceId, workspaceName: workspace.name };
}
