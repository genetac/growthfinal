import { NextRequest, NextResponse } from "next/server";
import { can, cmsActor, getSessionState } from "@/lib/auth";
import { db } from "@/lib/db";
import { POINTS_PROGRAM, STAMPS_PROGRAM, TERMS_VERSION, backfillContactsFromKit, bootReport, restrictedSettings, runtime } from "@/lib/engagement-runtime";
import { contactForUser, enrolMember, markRedemptionUsed } from "@/lib/loyalty";
import { eraseMember } from "@/lib/retention";
import { ConfigImportError, importEngagementConfig, importedConfig } from "@/lib/engagement-config";
import type { ApprovalRole } from "@/lib/engagement/packages/engagement-core/src/index";

export const dynamic = "force-dynamic";

/**
 * Engagement admin — one route for the review page (/engagement-review.html):
 *   GET                   → programs, approvals waiting, open vouchers, things needing a person, liability, contacts to review
 *   POST { action, ... }  → import-config · adjust · decide · use-voucher · cancel-voucher · enrol · erase · resolve-attention
 *                           · review-resolve · merge-plan · merge-request · merge · backfill-contacts
 * Everything is recorded with who did it. Nobody approves their own request.
 */

async function who() {
  const st = await getSessionState();
  const actor = await cmsActor();
  const role: ApprovalRole = st.role === "owner" ? "owner" : "staff";
  return { actor, role };
}

export async function GET() {
  if (!(await can("customers"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { engine, contacts } = await runtime();
  const now = new Date().toISOString();
  const programs = [POINTS_PROGRAM, STAMPS_PROGRAM].map((id) => {
    const c = engine.config(id);
    return { id, key: c.key, name: c.name, status: c.status, approvals: c.approvals, enrolment: c.enrolment, terms: c.terms };
  });
  return NextResponse.json({
    termsVersion: TERMS_VERSION,
    programs,
    boot: await bootReport(),
    attention: engine.openAttention(),
    approvals: engine.pendingApprovals(),
    vouchers: engine.openRedemptions(),
    review: contacts.reviewList(),
    liability: { points: engine.liabilityReport(POINTS_PROGRAM, now), stamps: engine.liabilityReport(STAMPS_PROGRAM, now) },
    restricted: await restrictedSettings(),
    contacts: contacts.list().length,
    config: await (async () => { const c = await importedConfig(); return c ? { source: "imported", version: c.source.version, businessType: c.businessType, payloadSha256: c.payloadSha256, importedAt: c.importedAt, importedBy: c.importedBy } : { source: "settings" }; })(),
    verificationKeyConfigured: Boolean((process.env.ENGAGEMENT_CONFIG_PUBLIC_KEY || "").trim()),
  });
}

export async function POST(req: NextRequest) {
  if (!(await can("customers"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || "");
  const { engine, contacts } = await runtime();
  const { actor, role } = await who();
  const now = new Date().toISOString();
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

  try {
    if (action === "import-config") {
      // Only the owner brings in a configuration; staff cannot change the rules of the program.
      if (role !== "owner") return bad("Tik savininkas gali įkelti konfigūraciją.", 403);
      const r = await importEngagementConfig(b.envelope, actor);
      return NextResponse.json({ ok: true, replay: r.replay, version: r.config.source.version, businessType: r.config.businessType });
    }
    if (action === "adjust") {
      const contact = contacts.get(String(b.contactId || ""));
      if (!contact) return bad("Klientas nerastas.", 404);
      const key = b.program === "stamps" ? "stamps" : "points";
      const acct = engine.accountsOfSubject(contact.id).find((a) => a.programKey === key);
      if (!acct) return bad("Klientas nedalyvauja programoje.");
      const amount = Math.trunc(Number(b.amount));
      const r = engine.requestAdjustment({ accountId: acct.id, amount, reason: String(b.reason || ""), by: actor, now });
      return NextResponse.json({ ok: true, approval: r.approval, applied: r.decision?.outcome === "applied" });
    }
    if (action === "decide") {
      const r = engine.decideRequest(String(b.approvalId || ""), { by: actor, approve: b.approve === true, now, role });
      return r.ok ? NextResponse.json({ ok: true, approval: r.approval, applied: r.decision?.outcome === "applied" }) : bad(r.refusal, 409);
    }
    if (action === "use-voucher") {
      const r = await markRedemptionUsed(String(b.code || ""), actor);
      return NextResponse.json({ ok: true, redemption: r });
    }
    if (action === "cancel-voucher") {
      return NextResponse.json({ ok: engine.cancelRedemption(String(b.id || ""), { by: actor, now }) });
    }
    if (action === "enrol") {
      // Staff enrol a customer who agreed in person (for example a phone customer).
      const r = await enrolMember(null, { contactId: String(b.contactId || ""), consent: b.consent === true, adultConfirmed: b.adult === true, by: actor });
      return NextResponse.json({ ok: true, ...r });
    }
    if (action === "erase") {
      const c = contacts.get(String(b.contactId || ""));
      if (!c) return bad("Klientas nerastas.", 404);
      return NextResponse.json({ ok: true, ...contacts.erase(c.id, { now, actor }) });
    }
    if (action === "resolve-attention") {
      return NextResponse.json({ ok: engine.resolveAttention(String(b.id || ""), actor, String(b.resolution || "handled"), now) });
    }
    if (action === "review-resolve") {
      contacts.resolveReview(String(b.id || ""), { by: actor, now, contactId: b.contactId ? String(b.contactId) : undefined });
      return NextResponse.json({ ok: true });
    }
    if (action === "merge-plan") return NextResponse.json({ ok: true, steps: contacts.planMerge(String(b.survivorId), String(b.mergedId)) });
    if (action === "merge-request") {
      const approval = contacts.requestMergeApproval(String(b.survivorId), String(b.mergedId), { by: actor, now, reason: String(b.reason || "Same person") });
      return NextResponse.json({ ok: true, approval });
    }
    if (action === "merge") {
      const r = contacts.merge(String(b.survivorId), String(b.mergedId), { by: actor, now, approvalId: b.approvalId ? String(b.approvalId) : undefined });
      return r.ok ? NextResponse.json(r) : NextResponse.json(r, { status: 409 });
    }
    if (action === "backfill-contacts") return NextResponse.json({ ok: true, ...(await backfillContactsFromKit()) });
    if (action === "erase-user") {
      const userId = String(b.userId || "");
      await contactForUser(userId);
      return NextResponse.json({ ok: true, ...(await eraseMember(userId, actor)) });
    }
  } catch (e) {
    if (e instanceof ConfigImportError) return NextResponse.json({ error: e.message, errors: e.errors }, { status: 422 });
    return bad(e instanceof Error ? e.message : "Klaida.");
  }
  void db;
  return bad("unknown-action");
}
