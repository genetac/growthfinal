import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import type {
  WorkspaceAccessSummary,
  WorkspaceRole,
  WorkspaceSnapshot,
} from "./types";
import {
  authenticatedEmailFromRequest,
  principalEmailFromRequest,
  runtimeValue,
} from "./runtime";

export type WorkspacePermission =
  | "read"
  | "operate"
  | "approve"
  | "manage-team"
  | "billing";

export type RequestWorkspaceAccess = {
  workspaceId: string | null;
  ownerEmail: string;
  memberEmail: string;
  role: WorkspaceRole;
  businessIds: string[] | null;
  authenticated: boolean;
};

const accessCache = new WeakMap<Request, Promise<RequestWorkspaceAccess>>();

const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const permissionsForRole = (role: WorkspaceRole) => ({
  canOperate: role !== "viewer",
  canApprove: role === "owner" || role === "admin",
  canManageTeam: role === "owner" || role === "admin",
  canManageBilling: role === "owner",
});

function parseBusinessScope(value: string): string[] | null {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    const ids = parsed
      .map((item) => String(item || "").trim())
      .filter(Boolean);
    return ids.includes("*") ? null : Array.from(new Set(ids));
  } catch {
    return [];
  }
}

async function resolveWorkspaceAccess(
  request: Request,
): Promise<RequestWorkspaceAccess> {
  const authenticatedEmail = authenticatedEmailFromRequest(request);
  const memberEmail = normalizeEmail(principalEmailFromRequest(request));
  const authenticated = Boolean(authenticatedEmail);

  if (!authenticated && memberEmail.endsWith("@growth-os.local")) {
    return {
      workspaceId: null,
      ownerEmail: memberEmail,
      memberEmail,
      role: "owner",
      businessIds: null,
      authenticated: false,
    };
  }

  await ensureRuntimeSchema();
  const db = getDb();
  const requestedWorkspaceId = request.headers
    .get("x-growth-os-workspace-id")
    ?.trim();
  const owned = await db.query.workspaces.findFirst({
    where: requestedWorkspaceId
      ? and(
          eq(workspaces.ownerEmail, memberEmail),
          eq(workspaces.id, requestedWorkspaceId),
        )
      : eq(workspaces.ownerEmail, memberEmail),
  });
  if (owned) {
    return {
      workspaceId: owned.id,
      ownerEmail: owned.ownerEmail,
      memberEmail,
      role: "owner",
      businessIds: null,
      authenticated,
    };
  }

  const membership = await db.query.workspaceMembers.findFirst({
    where: requestedWorkspaceId
      ? and(
          eq(workspaceMembers.workspaceId, requestedWorkspaceId),
          eq(workspaceMembers.email, memberEmail),
          eq(workspaceMembers.status, "active"),
        )
      : and(
          eq(workspaceMembers.email, memberEmail),
          eq(workspaceMembers.status, "active"),
        ),
    orderBy: [desc(workspaceMembers.updatedAt)],
  });
  if (membership) {
    const workspace = await db.query.workspaces.findFirst({
      where: eq(workspaces.id, membership.workspaceId),
    });
    if (workspace) {
      return {
        workspaceId: workspace.id,
        ownerEmail: workspace.ownerEmail,
        memberEmail,
        role: ["admin", "member", "viewer"].includes(membership.role)
          ? (membership.role as WorkspaceRole)
          : "viewer",
        businessIds: parseBusinessScope(membership.businessScopeJson),
        authenticated,
      };
    }
  }

  // A signed-in user without an existing membership becomes the owner of a
  // fresh trial workspace when the product-data boundary initializes it.
  if (requestedWorkspaceId) throw new Error('This workspace is not available to the signed-in user.');
  return {
    workspaceId: null,
    ownerEmail: memberEmail,
    memberEmail,
    role: "owner",
    businessIds: null,
    authenticated,
  };
}

export function workspaceAccessFromRequest(
  request: Request,
): Promise<RequestWorkspaceAccess> {
  const cached = accessCache.get(request);
  if (cached) return cached;
  const access = resolveWorkspaceAccess(request);
  accessCache.set(request, access);
  return access;
}

function permissionAllowed(
  access: RequestWorkspaceAccess,
  permission: WorkspacePermission,
) {
  const capability = permissionsForRole(access.role);
  if (permission === "read") return true;
  if (permission === "operate") return capability.canOperate;
  if (permission === "approve") return capability.canApprove;
  if (permission === "manage-team") return capability.canManageTeam;
  return capability.canManageBilling;
}

async function businessIdFromRequest(request: Request) {
  const urlBusinessId = new URL(request.url).searchParams.get("businessId");
  if (urlBusinessId) return urlBusinessId;
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return "";
  try {
    const input = (await request.clone().json()) as { businessId?: unknown };
    return typeof input.businessId === "string" ? input.businessId : "";
  } catch {
    return "";
  }
}

export async function assertRequestPermission(
  request: Request,
  permission: WorkspacePermission,
  explicitBusinessId = "",
) {
  const access = await workspaceAccessFromRequest(request);
  if (!permissionAllowed(access, permission)) {
    throw new Error(
      permission === "billing"
        ? "Only the workspace owner can manage billing."
        : permission === "manage-team"
          ? "Only workspace owners and admins can manage the team."
          : permission === "approve"
            ? "This action requires an owner or admin approval role."
            : "This workspace role is read-only.",
    );
  }
  if (access.businessIds !== null) {
    const businessId = explicitBusinessId || (await businessIdFromRequest(request));
    if (!businessId && permission !== "read") {
      throw new Error(
        "This team member is assigned to specific businesses and cannot create workspace-wide records.",
      );
    }
    if (businessId && !access.businessIds.includes(businessId)) {
      throw new Error("This business is outside your assigned access scope.");
    }
  }
  return access;
}

export async function ownerForRequest(
  request: Request,
  permission: WorkspacePermission = request.method === "GET" ? "read" : "operate",
) {
  return (await assertRequestPermission(request, permission)).ownerEmail;
}

function scopedRows<T extends { businessId: string }>(
  rows: T[],
  allowed: Set<string>,
) {
  return rows.filter((row) => allowed.has(row.businessId));
}

export async function scopeWorkspaceSnapshot(
  request: Request,
  snapshot: WorkspaceSnapshot,
): Promise<WorkspaceSnapshot> {
  const access = await workspaceAccessFromRequest(request);
  const capability = permissionsForRole(access.role);
  const summary: WorkspaceAccessSummary = {
    mode: !access.authenticated
      ? "local-personal"
      : "hosted-identity",
    ownerEmail: access.ownerEmail,
    memberEmail: access.memberEmail,
    role: access.role,
    businessScope: access.businessIds === null ? "all" : access.businessIds,
    ...capability,
    requireAuthConfigured:
      runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true",
    platformBoundary: !access.authenticated
      ? "Private local owner identity. The BAT launcher and local database remain on this machine."
      : access.role === "owner"
        ? "Authenticated hosted owner. Every request is resolved to this durable workspace before product data is read or changed."
        : `Authenticated ${access.role} access for ${access.memberEmail}; business scope and approval permissions are enforced server-side.`,
  };

  if (access.businessIds === null) {
    return {
      ...snapshot,
      access: summary,
      subscription: capability.canManageBilling
        ? snapshot.subscription
        : snapshot.subscription
          ? {
              ...snapshot.subscription,
              providerCustomerId: null,
              providerSubscriptionId: null,
            }
          : null,
    };
  }

  const allowed = new Set(access.businessIds);
  const businesses = snapshot.businesses.filter((business) =>
    allowed.has(business.id),
  );
  const filter = <T extends { businessId: string }>(rows: T[]) =>
    scopedRows(rows, allowed);
  const optionalFilter = <T extends { businessId: string | null }>(rows: T[]) =>
    rows.filter((row) => !row.businessId || allowed.has(row.businessId));

  return {
    ...snapshot,
    businesses,
    scans: filter(snapshot.scans),
    findings: filter(snapshot.findings),
    tasks: filter(snapshot.tasks),
    strategies: filter(snapshot.strategies),
    websites: filter(snapshot.websites),
    managedSites: filter(snapshot.managedSites),
    managedSiteReleases: filter(snapshot.managedSiteReleases),
    content: filter(snapshot.content),
    contentRevisions: filter(snapshot.contentRevisions),
    authority: filter(snapshot.authority),
    authorityTargets: filter(snapshot.authorityTargets),
    authorityPlacements: filter(snapshot.authorityPlacements),
    authorityFollowUps: filter(snapshot.authorityFollowUps),
    campaigns: filter(snapshot.campaigns),
    campaignAssets: filter(snapshot.campaignAssets),
    campaignTasks: filter(snapshot.campaignTasks),
    campaignApprovals: filter(snapshot.campaignApprovals),
    campaignExecutions: filter(snapshot.campaignExecutions),
    metrics: filter(snapshot.metrics),
    connectionChecks: optionalFilter(snapshot.connectionChecks),
    providerConnections: filter(snapshot.providerConnections),
    providerMeasurements: filter(snapshot.providerMeasurements),
    usage: optionalFilter(snapshot.usage),
    deliveryJobs: filter(snapshot.deliveryJobs),
    businessProfileReviews: filter(snapshot.businessProfileReviews),
    outreachDrafts: filter(snapshot.outreachDrafts),
    analytics: filter(snapshot.analytics),
    activity: snapshot.activity.filter((row) => {
      const businessId = (row as typeof row & { businessId?: string | null })
        .businessId;
      return !businessId || allowed.has(businessId);
    }),
    access: summary,
    subscription: null,
  };
}
