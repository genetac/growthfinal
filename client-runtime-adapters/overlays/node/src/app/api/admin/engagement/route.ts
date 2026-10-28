import { NextRequest, NextResponse } from "next/server";
import { can, cmsActor, getSessionState } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEFAULT_STAMP_REWARD, POINTS_PROGRAM, importedSuggestions, rewardTiers, setRewardTier, kitCoverage, referralSettings, saveReferralSettings, saveTierSettings, tierSettings, STAMPS_PROGRAM, TERMS_VERSION, backfillContactsFromKit, bootReport, restrictedSettings, rewardNameProblem, rewardWording, runtime, setStampRewardName } from "@/lib/engagement-runtime";
import { afterManual, contactForUser, correctActivity, enrolMember, explainOrder, findContacts, markRedemptionUsed, previewActivity, recordActivity, refundOrder } from "@/lib/loyalty";
import { eraseMember } from "@/lib/retention";
import { ConfigImportError, importEngagementConfig, importedConfig } from "@/lib/engagement-config";
import { OperationsError, exportMember, integrity, logPrivacy, privacyLog } from "@/lib/engagement-operations";
import { LaunchError, launchChecklist, ownerEstimates, setOwnerEstimates, simulate } from "@/lib/engagement-launch";
import { MarketingError, contactStats, marketingReadiness, marketingSettings, sendCampaignBatch, setMarketingSettings } from "@/lib/marketing-email";
import { MailServiceError, mailServices, saveMailService, testMailService } from "@/lib/mail-services";
import { segmentThresholds } from "@/lib/engagement-runtime";
import type { ApprovalRole } from "@/lib/engagement/packages/engagement-core/src/index";

export const dynamic = "force-dynamic";

/**
 * Engagement admin — one route for the review page (/engagement-review.html):
 *   GET                   → programs, approvals waiting, open vouchers, things needing a person, liability, contacts to review
 *   POST { action, ... }  → import-config · adjust · decide · use-voucher · cancel-voucher · enrol · erase · resolve-attention
 *                           · review-resolve · merge-plan · merge-request · merge · backfill-contacts
 *                           · mail-service-save · mail-service-test (owner: provider, login, password/API key, test message)
 *                           · consent-record (staff record a customer's yes/no to newsletters) · suppress-address
 *                           · marketing-settings (owner) · campaign-create · campaign-dry-run · campaign-approve · campaign-send · campaign-cancel
 *                           · stamp-reward-name · reward-wording (owner or staff: rename rewards; alcohol, tobacco, cash and draws are refused)
 *                           · contact-search · activity-preview · activity-record · activity-correct (staff record visits, bookings, jobs, payments, till sales)
 *                           · order-refund (a partial or full refund takes back the matching share of points) · order-explain (why an order earned what it did)
 *                           · member-export (owner: a person's data for an access request) · integrity (read-only ledger check)
 *                           · simulate (what an activity would earn, nothing recorded) · owner-estimates (owner: cost of one point/stamp for the liability estimate)
 *                           · reward-tier (owner: a reward only from a tier) · tier-override-request · tier-override-cancel (a member holds at least a tier until a date, after approval)
 *                           · referral-release-request (a blocked referral counts after another person approves; never self-referral) · referral-cancel
 *                           · tier-settings · referral-settings (owner: tiers by spend, visits or points; referral awards for both sides)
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
    liability: await (async () => { const e = await ownerEstimates(); return { points: engine.liabilityReport(POINTS_PROGRAM, now, e.costPerPointCents ?? undefined), stamps: engine.liabilityReport(STAMPS_PROGRAM, now, e.costPerStampCents ?? undefined) }; })(),
    estimates: await ownerEstimates(),
    launch: await launchChecklist(),
    privacyLog: await privacyLog(),
    restricted: await restrictedSettings(),
    contacts: contacts.list().length,
    config: await (async () => { const c = await importedConfig(); return c ? { source: "imported", version: c.source.version, businessType: c.businessType, payloadSha256: c.payloadSha256, importedAt: c.importedAt, importedBy: c.importedBy } : { source: "settings" }; })(),
    verificationKeyConfigured: Boolean((process.env.ENGAGEMENT_CONFIG_PUBLIC_KEY || "").trim()),
    marketing: { settings: await marketingSettings(), campaigns: (await runtime()).campaigns.list(), readiness: await marketingReadiness() },
    mail: await mailServices(),
    coverage: await kitCoverage(),
    manual: (await runtime()).manual.list(50),
    tiers: { settings: await tierSettings(), suggested: (await importedSuggestions()).tiers, ladder: engine.config(POINTS_PROGRAM).ladder, members: (await runtime()).tiers.counts(), rewardTiers: await rewardTiers(), overrides: (await runtime()).tiers.overrides(50) },
    referrals: { settings: await referralSettings(), suggested: (await importedSuggestions()).referral, policy: engine.config(POINTS_PROGRAM).referral, list: (await runtime()).referrals.list(100) },
    wording: await (async () => {
      const w = await rewardWording();
      const card = engine.config(STAMPS_PROGRAM).rewards.find((r) => r.key === "full-card");
      const catalog = await db.reward.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, name: true, description: true, pointsCost: true, active: true } });
      return { stampRewardName: card?.name ?? DEFAULT_STAMP_REWARD, stampRewardOwnName: w.stampRewardName, changedBy: w.by, changedAt: w.at, rewards: catalog.map((r) => ({ ...r, source: r.id.startsWith("cfg-") ? "program file" : "kit" })) };
    })(),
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
      if (r.ok && r.approval.subject === "manual_activity") { const m = (await runtime()).manual.byApproval(r.approval.id); if (m) await afterManual(m.id); }
      // A released referral may have paid at once: both members' tiers follow.
      if (r.ok && r.approval.subject === "referral_release" && r.approval.state === "approved" && r.approval.accountId) {
        const { tiers, referrals } = await runtime();
        const row = referrals.list(500).find((x) => x.releaseApprovalId === r.approval.id);
        tiers.evaluate(r.approval.accountId, now);
        const referee = row ? engine.accountsOfSubject(row.refereeContactId).find((a) => a.programKey === "points") : undefined;
        if (referee?.status === "active") tiers.evaluate(referee.id, now);
      }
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
      const r = contacts.erase(c.id, { now, actor });
      await logPrivacy("erase", c.id, actor);
      return NextResponse.json({ ok: true, ...r });
    }
    if (action === "member-export") return NextResponse.json({ ok: true, export: await exportMember({ contactId: String(b.contactId || ""), email: String(b.email || "") }, actor, role) });
    if (action === "integrity") {
      return NextResponse.json({ ok: true, integrity: await integrity() });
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
    if (action === "mail-service-save") {
      const target = b.target === "newsletter" ? "newsletter" : "main";
      return NextResponse.json({ ok: true, mail: await saveMailService(target, (b.value || {}) as Record<string, unknown>, actor, role) });
    }
    if (action === "mail-service-test") {
      const target = b.target === "newsletter" ? "newsletter" : "main";
      return NextResponse.json({ ok: true, test: await testMailService(target, String(b.to || "").trim(), actor, role) });
    }
    if (action === "consent-record") {
      // A customer said yes or no in person or on the phone. Recorded as a new consent row with who wrote it down.
      const c = contacts.get(String(b.contactId || ""));
      if (!c || c.mergedInto) return bad("Klientas nerastas.", 404);
      if (b.state !== "granted" && b.state !== "withdrawn") return bad("Nurodykite sutikimą arba atsisakymą.");
      if (b.state === "granted" && !c.emailNorm) return bad("Šis klientas neturi el. pašto adreso.");
      contacts.recordConsent(c.id, "marketing_email", b.state, { version: String(b.version || "staff-recorded").slice(0, 60), source: `staff:${actor}`, at: now });
      return NextResponse.json({ ok: true, canContact: contacts.canContact(c.id, "marketing_email") });
    }
    if (action === "suppress-address") {
      // Someone asked by phone or e-mail not to receive newsletters, or an address bounced outside the kit.
      const email = String(b.email || "").trim().toLowerCase();
      if (!/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(email)) return bad("Įveskite tikrą el. pašto adresą.");
      const { campaigns } = await runtime();
      campaigns.suppress(email, String(b.reason || "staff").slice(0, 40), `staff:${actor}`, now);
      return NextResponse.json({ ok: true });
    }
    if (action === "simulate") return NextResponse.json({ ok: true, simulation: await simulate((b.value || {}) as Record<string, unknown>) });
    if (action === "owner-estimates") return NextResponse.json({ ok: true, estimates: await setOwnerEstimates((b.value || {}) as Record<string, unknown>, actor, role) });
    if (action === "marketing-settings") {
      const v = (b.value || {}) as Record<string, unknown>;
      return NextResponse.json({ ok: true, settings: await setMarketingSettings({ enabled: typeof v.enabled === "boolean" ? v.enabled : undefined, senderName: typeof v.senderName === "string" ? v.senderName : undefined, postalAddress: typeof v.postalAddress === "string" ? v.postalAddress : undefined, perRun: v.perRun === undefined ? undefined : Number(v.perRun), perDay: v.perDay === undefined ? undefined : Number(v.perDay) }, actor, role) });
    }
    if (action === "campaign-create") {
      const { campaigns } = await runtime();
      return NextResponse.json({ ok: true, campaign: campaigns.create({ subject: String(b.subject || ""), body: String(b.body || ""), audience: String(b.audience || "all") as never, by: actor, now }) });
    }
    if (action === "campaign-dry-run") {
      const { campaigns } = await runtime();
      return NextResponse.json({ ok: true, ...campaigns.dryRun(String(b.id || ""), { stats: await contactStats(), thresholds: await segmentThresholds(), now }) });
    }
    if (action === "campaign-approve") {
      const { campaigns } = await runtime();
      const mode = engine.config(POINTS_PROGRAM).approvals.mode;
      const r = campaigns.approve(String(b.id || ""), { by: actor, role, mode, now });
      return r.ok ? NextResponse.json(r) : bad(r.refusal, 409);
    }
    if (action === "campaign-send") return NextResponse.json({ ok: true, ...(await sendCampaignBatch(String(b.id || ""), now)) });
    if (action === "campaign-cancel") {
      const { campaigns } = await runtime();
      return NextResponse.json({ ok: campaigns.cancel(String(b.id || "")) });
    }
    if (action === "stamp-reward-name") {
      const name = typeof b.name === "string" && b.name.trim() ? b.name : null;
      await setStampRewardName(name, actor);
      return NextResponse.json({ ok: true, stampRewardName: name });
    }
    if (action === "reward-wording") {
      const id = String(b.rewardId || "");
      const name = String(b.name || "").trim();
      const description = typeof b.description === "string" ? b.description.trim().slice(0, 300) : undefined;
      const problem = (await rewardNameProblem(name)) ?? (description && description.length >= 2 ? await rewardNameProblem(description.slice(0, 80)) : null);
      if (problem) return bad(problem);
      const row = await db.reward.findUnique({ where: { id } });
      if (!row) return bad("Prizas nerastas.", 404);
      const reward = await db.reward.update({ where: { id }, data: { name, ...(description !== undefined ? { description } : {}) } });
      return NextResponse.json({ ok: true, reward: { id: reward.id, name: reward.name, description: reward.description }, by: actor });
    }
    if (action === "contact-search") return NextResponse.json({ ok: true, contacts: await findContacts(String(b.q || "").slice(0, 80)) });
    if (action === "activity-preview") return NextResponse.json({ ok: true, preview: await previewActivity(b.value || {}, actor) });
    if (action === "activity-record") return NextResponse.json({ ok: true, ...(await recordActivity(b.value || {}, actor)) });
    if (action === "activity-correct") return NextResponse.json({ ok: true, ...(await correctActivity(String(b.id || ""), String(b.reason || ""), actor)) });
    if (action === "order-refund") return NextResponse.json({ ok: true, refund: await refundOrder(String(b.orderId || ""), { amountEuro: Number(b.amountEuro), reference: String(b.reference || "").slice(0, 120), by: actor }) });
    if (action === "order-explain") return NextResponse.json({ ok: true, explanation: await explainOrder(String(b.orderId || "")) });
    if (action === "reward-tier") return NextResponse.json({ ok: true, rewardTiers: await setRewardTier(String(b.rewardId || ""), b.tier ? String(b.tier) : null, role) });
    if (action === "tier-override-request") {
      const c = contacts.get(String(b.contactId || ""));
      const acct = c ? engine.accountsOfSubject(c.id).find((a) => a.programKey === "points") : undefined;
      if (!acct) return bad("Klientas nedalyvauja programoje.");
      const { tiers } = await runtime();
      return NextResponse.json({ ok: true, ...tiers.requestOverride({ accountId: acct.id, tier: String(b.tier || ""), until: String(b.until || ""), reason: String(b.reason || ""), by: actor, now }) });
    }
    if (action === "tier-override-cancel") { const { tiers } = await runtime(); return NextResponse.json({ ok: tiers.cancelOverride(String(b.id || ""), actor, now) }); }
    if (action === "referral-release-request") {
      const { referrals } = await runtime();
      const r = referrals.requestRelease(String(b.id || ""), { by: actor, reason: String(b.reason || ""), now });
      const msg: Record<string, string> = { unknown_referral: "Rekomendacija nerasta.", not_blocked: "Ši rekomendacija neužblokuota.", never_releasable: "Rekomendacijos sau pačiam atblokuoti negalima.", not_allowed_by_policy: "Programos taisyklės neleidžia atblokuoti tokios rekomendacijos.", referrals_off: "Rekomendacijos išjungtos." };
      return r.ok ? NextResponse.json(r) : bad(msg[r.refusal] ?? r.refusal, 409);
    }
    if (action === "referral-cancel") { const { referrals } = await runtime(); return NextResponse.json({ ok: referrals.cancel(String(b.id || ""), { by: actor, reason: String(b.reason || ""), now }) }); }
    if (action === "tier-settings") return NextResponse.json({ ok: true, settings: await saveTierSettings((b.value || {}) as never, actor, role) });
    if (action === "referral-settings") return NextResponse.json({ ok: true, settings: await saveReferralSettings((b.value || {}) as never, actor, role) });
    if (action === "backfill-contacts") return NextResponse.json({ ok: true, ...(await backfillContactsFromKit()) });
    if (action === "erase-user") {
      const userId = String(b.userId || "");
      await contactForUser(userId);
      return NextResponse.json({ ok: true, ...(await eraseMember(userId, actor)) });
    }
  } catch (e) {
    if (e instanceof ConfigImportError) return NextResponse.json({ error: e.message, errors: e.errors }, { status: 422 });
    if (e instanceof MarketingError) return bad(e.message, 409);
    if (e instanceof LaunchError) return bad(e.message, 400);
    if (e instanceof OperationsError) return bad(e.message, e.status);
    if (e instanceof MailServiceError) return bad(e.message, 400);
    return bad(e instanceof Error ? e.message : "Klaida.");
  }
  return bad("unknown-action");
}
