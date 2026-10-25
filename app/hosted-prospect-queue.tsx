"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const GROWTH_OS_EXTENSION_ID = "lndpjngnchkejpgabamdeofpjphafolm";

type Prospect = {
  id: string;
  businessId?: string | null;
  scoutLeadId: string;
  name: string;
  address: string;
  city: string;
  country: string;
  mapsUrl: string;
  websiteUrl: string;
  contactEmail: string;
  contactPhone: string;
  contactProvenance: Array<Record<string, unknown>>;
  opportunityScore: number | null;
  opportunityReasons: string[];
  outreachCopy: Record<string, unknown>;
  stage: string;
  owner: string;
  outcome: string;
  nextAction: string;
  followUpAt: string | null;
  notes: string;
  workflowUpdatedAt: string;
  doNotContact: boolean;
  doNotContactReason: string;
  doNotContactAt: string | null;
  lastOutreachIntentChannel: string;
  lastOutreachIntentAt: string | null;
  sourceUpdatedAt: string;
  updatedAt: string;
};


type SalesCloseState = {
  engineVersion: string;
  business: null | { id: string; name: string; category: string; city: string; country: string; website: string; phone: string; address: string };
  materialization: { linked: boolean; detailedScoutEvidenceAvailable: boolean; sourceRunId: string; note: string };
  lifecycle: null | Record<string, unknown>;
  catalog: Array<{
    id: string; name: string; description: string; status: string; currency: string; priceType: string; amount: number | null; billingCadence: string; deliverables: string[];
    recommendation: { eligible: boolean; blockers: string[]; score: number };
  }>;
  recommendedCatalogItemIds: string[];
  compiler: null | { id: string; opportunityCount: number; nextBestOpportunityId: string; nextBestActionId: string; missingEvidence: unknown[]; boundary: string; updatedAt: string };
  opportunities: Array<{ id: string; title: string; objective: string; reason: string; category: string; priorityScore: number; opportunityScore: number; componentCoveragePercent: number; expectedValue: Record<string, unknown>; status: string; isNextBest: boolean }>;
  recommendedOpportunityIds: string[];
  latestProposal: null | {
    id: string; proposalNumber: string; status: string; effectiveStatus: string; title: string; clientEmail: string; currency: string; serviceLines: Array<Record<string, unknown>>; opportunityLines: Array<Record<string, unknown>>; pricing: Record<string, unknown>; expectedValue: Record<string, unknown>; validUntil: string; acceptedAt: string | null; declinedAt: string | null; response: null | Record<string, unknown>;
  };
  proposals: Array<Record<string, unknown>>;
  canApprove: boolean;
  boundary: string;
};

type QueueState = {
  summary: {
    total: number;
    active: number;
    new: number;
    contacted: number;
    proposals: number;
    won: number;
    suppressed: number;
    dueFollowUps: number;
  };
  prospects: Prospect[];
  activities?: Array<{
    id: string;
    activityType: string;
    channel: string;
    outcome: string;
    note: string;
    actor: string;
    occurredAt: string;
  }>;
  salesClose?: SalesCloseState | null;
  emailDeliveries?: Array<{
    id: string;
    senderEmail: string;
    recipientEmail: string;
    subject: string;
    providerMessageId: string;
    status: string;
    requestedAt: string;
    acceptedAt: string | null;
    failedAt: string | null;
    lastError: string;
  }>;
};

type GmailStatus = {
  configured: boolean;
  connected: boolean;
  status: string;
  senderEmail: string;
  dailySendLimit: number;
  sentOrCommittedToday: number;
  remainingToday: number;
  lastError: string;
  callbackUri: string;
  scopeBoundary: string;
};

type Draft = {
  stage: string;
  owner: string;
  outcome: string;
  nextAction: string;
  followUpAt: string;
  notes: string;
  contactEmail: string;
  contactPhone: string;
  emailSubject: string;
  emailBody: string;
};

function callGrowthExtension<T>(message: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const chromeApi = (window as typeof window & {
      chrome?: {
        runtime?: {
          lastError?: { message?: string };
          sendMessage?: (
            extensionId: string,
            payload: Record<string, unknown>,
            callback: (response: T) => void,
          ) => void;
        };
      };
    }).chrome;
    if (!chromeApi?.runtime?.sendMessage) {
      reject(new Error("Scout is not reachable from this browser."));
      return;
    }
    chromeApi.runtime.sendMessage(GROWTH_OS_EXTENSION_ID, message, (response) => {
      const failure = chromeApi.runtime?.lastError?.message;
      if (failure) reject(new Error(failure));
      else if (!response) reject(new Error("Scout did not respond."));
      else resolve(response);
    });
  });
}

const safeText = (value: unknown) => typeof value === "string" ? value.trim() : "";
const digits = (value: string) => value.replace(/\D/g, "");
const safeHttpHref = (value: unknown) => {
  const raw = safeText(value);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : "";
  } catch {
    return "";
  }
};

function isLithuanianProspect(prospect: Prospect) {
  return /lithuania|lietuva|\+370|[ĄČĘĖĮŠŲŪŽąčęėįšųūž]/i.test(`${prospect.country} ${prospect.address} ${prospect.contactPhone}`);
}

function fallbackCopy(prospect: Prospect) {
  const reasons = prospect.opportunityReasons.filter(Boolean).slice(0, 3);
  const lead = reasons[0] || "a few public Google Maps / website items worth checking";
  if (isLithuanianProspect(prospect)) {
    return {
      subject: `Trumpa idėja dėl ${prospect.name}`,
      emailBody: `Sveiki,\n\nperžiūrėjau viešai matomą „${prospect.name}“ informaciją Google Maps ir, kai buvo prieinama, svetainėje.${reasons.length ? `\n\nTrumpai užfiksavau:\n${reasons.map((r) => `• ${r}`).join("\n")}` : ""}\n\nJei aktualu, galiu atsiųsti trumpą auditą su šaltiniais ir parodyti, ką pirmiausia būtų verta sutvarkyti. Be įsipareigojimų.\n\nPagarbiai`,
      messageBody: `Sveiki, peržiūrėjau viešą „${prospect.name}“ Google Maps / svetainės informaciją ir užfiksavau ${lead}. Jei norite, galiu atsiųsti trumpą auditą su šaltiniais ir konkrečiais pataisymais.`,
      callOpener: `Sveiki, trumpai — peržiūrėjau viešą „${prospect.name}“ Google Maps profilį ir svetainę. Užfiksavau ${lead}. Ar galėčiau per minutę pasakyti, ką pirmiausia siūlyčiau sutvarkyti?`,
    };
  }
  return {
    subject: `A quick idea for ${prospect.name}`,
    emailBody: `Hi,\n\nI reviewed the public Google Maps information for ${prospect.name} and, where available, the website.${reasons.length ? `\n\nI captured:\n${reasons.map((r) => `• ${r}`).join("\n")}` : ""}\n\nIf useful, I can send a short source-linked audit and show you the first changes I would prioritize. No obligation.\n\nBest regards`,
    messageBody: `Hi, I reviewed the public Google Maps / website information for ${prospect.name} and noticed ${lead}. If useful, I can send a short source-linked audit with the exact fixes I would prioritize.`,
    callOpener: `Hi — I reviewed the public Google Maps profile and website for ${prospect.name} and noticed ${lead}. Could I take one minute to explain what I would prioritize first?`,
  };
}

function proposalEmailCopy(prospect: Prospect) {
  if (isLithuanianProspect(prospect)) {
    return {
      subject: `${prospect.name} — augimo pasiūlymas`,
      body: `Sveiki,

parengiau trumpą, viešais duomenimis ir Growth OS užfiksuotais įrodymais pagrįstą pasiūlymą dėl „${prospect.name}“.

Pasiūlymą galite peržiūrėti čia:
{proposalUrl}

Nuorodoje matysite konkrečią apimtį, kainodarą ir ją pagrindžiančius įrodymus. Pasiūlymo priėmimas pats savaime neautorizuoja mokėjimo ar svetainės pakeitimų.

Pagarbiai`,
    };
  }
  return {
    subject: `${prospect.name} — growth proposal`,
    body: `Hi,

I prepared a concise proposal for ${prospect.name} based on public information and evidence captured by Growth OS.

You can review it here:
{proposalUrl}

The link shows the exact scope, pricing and supporting evidence. Accepting the proposal by itself does not authorize payment or website changes.

Best regards`,
  };
}

function prospectCopy(prospect: Prospect) {
  const fallback = fallbackCopy(prospect);
  return {
    subject: safeText(prospect.outreachCopy.subject) || fallback.subject,
    emailBody: safeText(prospect.outreachCopy.emailBody) || fallback.emailBody,
    messageBody: safeText(prospect.outreachCopy.messageBody) || fallback.messageBody,
    callOpener: safeText(prospect.outreachCopy.callOpener) || fallback.callOpener,
  };
}

function toInputDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function fromInputDateTime(value: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

export function HostedProspectQueue() {
  const [state, setState] = useState<QueueState | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [activities, setActivities] = useState<QueueState["activities"]>([]);
  const [emailDeliveries, setEmailDeliveries] = useState<QueueState["emailDeliveries"]>([]);
  const [salesClose, setSalesClose] = useState<SalesCloseState | null>(null);
  const [proposalServiceIds, setProposalServiceIds] = useState<string[]>([]);
  const [proposalOpportunityIds, setProposalOpportunityIds] = useState<string[]>([]);
  const [proposalReviewUrl, setProposalReviewUrl] = useState("");
  const [proposalSubject, setProposalSubject] = useState("");
  const [proposalBody, setProposalBody] = useState("");
  const [quickServiceName, setQuickServiceName] = useState("Local Growth Sprint");
  const [quickServiceAmount, setQuickServiceAmount] = useState("");
  const [gmail, setGmail] = useState<GmailStatus | null>(null);
  const [followUpDays, setFollowUpDays] = useState(3);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState("");
  const [preparedDestination, setPreparedDestination] = useState("");
  const [busy, setBusy] = useState(false);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [includeSuppressed, setIncludeSuppressed] = useState(false);

  const loadGmail = useCallback(async () => {
    const response = await fetch("/api/connections/gmail-outreach", { cache: "no-store" });
    const payload = await response.json() as GmailStatus & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load Gmail outreach connection.");
    setGmail(payload);
    return payload;
  }, []);

  const loadQueue = useCallback(async (keepSelection = true) => {
    const params = new URLSearchParams();
    if (includeClosed) params.set("closed", "1");
    if (includeSuppressed) params.set("suppressed", "1");
    const response = await fetch(`/api/prospects/mobile?${params.toString()}`, { cache: "no-store" });
    const payload = await response.json() as QueueState & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load hosted prospect queue.");
    setState(payload);
    void callGrowthExtension({
      type: "growth-os-apply-hosted-prospect-state-v0480",
      prospects: payload.prospects.map((prospect) => ({
        scoutLeadId: prospect.scoutLeadId,
        stage: prospect.stage,
        owner: prospect.owner,
        outcome: prospect.outcome,
        nextAction: prospect.nextAction,
        followUpAt: prospect.followUpAt,
        notes: prospect.notes,
        contactEmail: prospect.contactEmail,
        contactPhone: prospect.contactPhone,
        doNotContact: prospect.doNotContact,
        doNotContactReason: prospect.doNotContactReason,
        doNotContactAt: prospect.doNotContactAt,
        lastOutreachIntentChannel: prospect.lastOutreachIntentChannel,
        lastOutreachIntentAt: prospect.lastOutreachIntentAt,
        workflowUpdatedAt: prospect.workflowUpdatedAt,
      })),
    }).catch(() => undefined);
    setSelectedId((current) => keepSelection && payload.prospects.some((p) => p.id === current)
      ? current
      : payload.prospects[0]?.id || "");
  }, [includeClosed, includeSuppressed]);

  const syncScout = useCallback(async (silent = false) => {
    try {
      if (!silent) setNotice("Syncing Scout outbox…");
      const pulled = await callGrowthExtension<{ ok: boolean; events?: Array<Record<string, unknown>> }>({
        type: "growth-os-pull-outbox-v9310",
        limit: 100,
      });
      const events = Array.isArray(pulled.events) ? pulled.events : [];
      if (!pulled.ok || !events.length) {
        if (!silent) setNotice("Scout is connected; no unsynced prospect events are waiting.");
        return 0;
      }
      const response = await fetch("/api/workflows/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ events }),
      });
      const payload = await response.json() as {
        accepted?: string[];
        rejected?: Array<{ eventId?: string; retryable?: boolean }>;
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Scout event sync failed.");
      const accepted = Array.isArray(payload.accepted) ? payload.accepted : [];
      const discarded = Array.isArray(payload.rejected)
        ? payload.rejected.filter((item) => item.retryable === false && item.eventId).map((item) => String(item.eventId))
        : [];
      const ack = Array.from(new Set([...accepted, ...discarded]));
      if (ack.length) {
        await callGrowthExtension({ type: "growth-os-ack-outbox-v9310", eventIds: ack });
      }
      if (!silent) setNotice(`Synced ${accepted.length} Scout event${accepted.length === 1 ? "" : "s"}.`);
      return accepted.length;
    } catch (error) {
      if (!silent) setNotice(error instanceof Error ? error.message : "Scout is not reachable in this browser.");
      return 0;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await syncScout(true);
      if (!cancelled) await Promise.all([loadQueue(false), loadGmail()]);
      const params = new URLSearchParams(window.location.search);
      if (!cancelled && params.get("gmail") === "connected") setNotice("Gmail send-only connection is ready.");
      if (!cancelled && params.get("gmail") === "error") setNotice(params.get("reason") || "Gmail connection failed.");
    })().catch((error) => !cancelled && setNotice(error instanceof Error ? error.message : "Could not load prospect queue."));
    return () => { cancelled = true; };
  }, [loadGmail, loadQueue, syncScout]);

  const selected = useMemo(() => state?.prospects.find((p) => p.id === selectedId) || null, [state, selectedId]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (!selected) {
        setDraft(null);
        setActivities([]);
        setEmailDeliveries([]);
        setSalesClose(null);
        setProposalServiceIds([]);
        setProposalOpportunityIds([]);
        setProposalReviewUrl("");
        return;
      }
      const initialCopy = prospectCopy(selected);
      setDraft({
        stage: selected.stage,
        owner: selected.owner,
        outcome: selected.outcome,
        nextAction: selected.nextAction,
        followUpAt: toInputDateTime(selected.followUpAt),
        notes: selected.notes,
        contactEmail: selected.contactEmail,
        contactPhone: selected.contactPhone,
        emailSubject: initialCopy.subject,
        emailBody: initialCopy.emailBody,
      });
      void fetch(`/api/prospects/mobile?prospectId=${encodeURIComponent(selected.id)}&closed=1&suppressed=1`, { cache: "no-store" })
        .then(async (response) => {
          const payload = await response.json() as QueueState;
          if (!response.ok) throw new Error("Prospect activity could not be loaded.");
          return payload;
        })
        .then((payload) => {
          if (cancelled) return;
          setActivities(payload.activities || []);
          setEmailDeliveries(payload.emailDeliveries || []);
          const close = payload.salesClose || null;
          setSalesClose(close);
          setProposalServiceIds(close?.recommendedCatalogItemIds || []);
          setProposalOpportunityIds(close?.recommendedOpportunityIds || []);
          const proposalCopy = proposalEmailCopy(selected);
          setProposalSubject(proposalCopy.subject);
          setProposalBody(proposalCopy.body);
        })
        .catch(() => {
          if (cancelled) return;
          setActivities([]);
          setEmailDeliveries([]);
          setSalesClose(null);
        });
    });
    return () => { cancelled = true; };
  }, [selected]);

  async function savePatch(patch: Record<string, unknown>, message = "Prospect updated.") {
    if (!selected) return;
    setBusy(true);
    try {
      const response = await fetch("/api/prospects/mobile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "update", prospectId: selected.id, patch }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Prospect update failed.");
      setNotice(message);
      await loadQueue(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Prospect update failed.");
    } finally {
      setBusy(false);
    }
  }

  function recordIntent(channel: string, recipient: string) {
    if (!selected) return;
    void fetch("/api/prospects/mobile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ action: "record-outreach-intent", prospectId: selected.id, channel, recipient }),
    }).catch(() => undefined);
  }

  function launch(channel: "call" | "sms" | "whatsapp" | "email") {
    if (!selected || selected.doNotContact) return;
    const copy = prospectCopy(selected);
    const phone = draft?.contactPhone || selected.contactPhone;
    const email = draft?.contactEmail || selected.contactEmail;
    let href = "";
    let recipient = "";
    if (channel === "call" && phone) { recipient = phone; href = `tel:${phone.replace(/[^+\d]/g, "")}`; }
    if (channel === "sms" && phone) { recipient = phone; href = `sms:${phone.replace(/[^+\d]/g, "")}?body=${encodeURIComponent(copy.messageBody)}`; }
    if (channel === "whatsapp" && phone && (phone.trim().startsWith("+") || phone.trim().startsWith("00") || digits(phone).length >= 11)) {
      recipient = phone; href = `https://wa.me/${digits(phone)}?text=${encodeURIComponent(copy.messageBody)}`;
    }
    if (channel === "email" && email) {
      recipient = email;
      const subject = draft?.emailSubject || copy.subject;
      const emailBody = draft?.emailBody || copy.emailBody;
      href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`;
    }
    if (!href) {
      setNotice(`No usable source-linked ${channel === "email" ? "email" : "phone"} is available for this action.`);
      return;
    }
    recordIntent(channel, recipient);
    setNotice(channel === "call" ? "Phone app opened; call completion is not confirmed." : `${channel} composer opened; sending is not confirmed.`);
    setPreparedDestination(href);
    window.open(href, "_blank", "noopener,noreferrer");
  }

  async function connectGmail() {
    const destination = window.open("about:blank", "_blank");
    if (destination) destination.opener = null;
    setPreparedDestination("");
    setBusy(true);
    try {
      const response = await fetch("/api/connections/gmail-outreach/start", { method: "POST" });
      const payload = await response.json() as { authorizationUrl?: string; error?: string };
      if (!response.ok || !payload.authorizationUrl) throw new Error(payload.error || "Gmail authorization could not start.");
      setPreparedDestination(payload.authorizationUrl);
      if (destination) destination.location.href = payload.authorizationUrl;
      setNotice("Authorization is ready in a separate tab. If it did not open, use the prepared destination link.");
    } catch (error) {
      if (destination) destination.document.body.textContent = "Authorization could not start. See the original Growth OS workspace for the error.";
      setNotice(error instanceof Error ? error.message : "Gmail authorization could not start.");
    } finally {
      setBusy(false);
    }
  }

  async function disconnectGmail() {
    if (!window.confirm("Disconnect Growth OS from Gmail sending?")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/connections/gmail-outreach", { method: "DELETE" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Gmail could not be disconnected.");
      await loadGmail();
      setNotice("Gmail sending disconnected.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Gmail could not be disconnected.");
    } finally {
      setBusy(false);
    }
  }

  async function sendViaGmail() {
    if (!selected || !draft || selected.doNotContact) return;
    const recipientEmail = draft.contactEmail.trim();
    if (!gmail?.connected || !recipientEmail || !draft.emailSubject.trim() || !draft.emailBody.trim()) return;
    if (!window.confirm(`Send this reviewed email from ${gmail.senderEmail} to ${recipientEmail}?`)) return;
    setBusy(true);
    try {
      // Persist the currently reviewed public business email before the server-side
      // send boundary checks it. This prevents arbitrary recipient injection.
      if (recipientEmail !== selected.contactEmail) {
        const saveResponse = await fetch("/api/prospects/mobile", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "update", prospectId: selected.id, patch: { contactEmail: recipientEmail } }),
        });
        const savePayload = await saveResponse.json() as { error?: string };
        if (!saveResponse.ok) throw new Error(savePayload.error || "Business email could not be saved before sending.");
      }
      const response = await fetch("/api/prospects/mobile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "send-email",
          prospectId: selected.id,
          recipientEmail,
          subject: draft.emailSubject,
          body: draft.emailBody,
          followUpDays,
          idempotencyKey: `mobile-email:${selected.id}:${crypto.randomUUID()}`,
        }),
      });
      const payload = await response.json() as {
        duplicate?: boolean;
        delivery?: { providerMessageId?: string; status?: string };
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Gmail did not accept the send request.");
      setNotice(payload.duplicate
        ? "This exact send request was already processed; no duplicate email was sent."
        : `Gmail accepted the send request${payload.delivery?.providerMessageId ? ` · message ${payload.delivery.providerMessageId}` : ""}. Delivery/read/reply are not confirmed.`);
      await Promise.all([loadQueue(true), loadGmail()]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Gmail did not accept the send request.");
    } finally {
      setBusy(false);
    }
  }


  async function refreshSelectedSalesClose() {
    if (!selected) return null;
    const response = await fetch(`/api/prospects/mobile?prospectId=${encodeURIComponent(selected.id)}&closed=1&suppressed=1`, { cache: "no-store" });
    const payload = await response.json() as QueueState & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not refresh proposal state.");
    setActivities(payload.activities || []);
    setEmailDeliveries(payload.emailDeliveries || []);
    const close = payload.salesClose || null;
    setSalesClose(close);
    if (close) {
      setProposalServiceIds((current) => current.filter((id) => close.catalog.some((service) => service.id === id)).length
        ? current.filter((id) => close.catalog.some((service) => service.id === id))
        : close.recommendedCatalogItemIds);
      setProposalOpportunityIds((current) => current.filter((id) => close.opportunities.some((item) => item.id === id)).length
        ? current.filter((id) => close.opportunities.some((item) => item.id === id))
        : close.recommendedOpportunityIds);
    }
    return close;
  }

  async function postCloseAction(action: string, extra: Record<string, unknown> = {}) {
    if (!selected) return null;
    setBusy(true);
    try {
      const response = await fetch("/api/prospects/mobile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, prospectId: selected.id, ...extra }),
      });
      const payload = await response.json() as Record<string, unknown> & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Sales close action failed.");
      await loadQueue(true);
      await refreshSelectedSalesClose();
      return payload;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Sales close action failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function materializeForProposal() {
    const result = await postCloseAction("materialize");
    if (result) setNotice("Prospect is linked to the canonical Digital Twin and the current Next Best Action was compiled.");
  }

  async function prepareProposal() {
    const result = await postCloseAction("prepare-proposal", {
      catalogItemIds: proposalServiceIds,
      opportunityIds: proposalOpportunityIds,
      validDays: 14,
    });
    if (result) {
      setProposalReviewUrl("");
      setNotice("Immutable proposal draft prepared from the current evidence/action graph. Review it before creating a client link.");
    }
  }

  async function issueProposalLink() {
    const proposal = salesClose?.latestProposal;
    if (!proposal) return;
    const result = await postCloseAction("issue-proposal-link", { proposalId: proposal.id });
    const reviewUrl = safeText(result?.reviewUrl);
    if (reviewUrl) {
      setProposalReviewUrl(reviewUrl);
      try { await navigator.clipboard?.writeText(reviewUrl); } catch { /* optional */ }
      setNotice("Proposal review link created and copied when browser permissions allowed. Creating the link does not confirm delivery.");
    }
  }

  async function sendProposalViaGmail() {
    const proposal = salesClose?.latestProposal;
    if (!selected || !proposal || !draft?.contactEmail || selected.doNotContact || !gmail?.connected) return;
    if (!window.confirm(`Send this reviewed proposal email from ${gmail.senderEmail} to ${draft.contactEmail}?`)) return;
    const result = await postCloseAction("send-proposal-email", {
      proposalId: proposal.id,
      recipientEmail: draft.contactEmail,
      subject: proposalSubject,
      body: proposalBody,
      followUpDays,
      idempotencyKey: `mobile-proposal-email:${selected.id}:${proposal.id}:${crypto.randomUUID()}`,
    });
    const reviewUrl = safeText(result?.reviewUrl);
    if (reviewUrl) setProposalReviewUrl(reviewUrl);
    if (result) {
      await loadGmail();
      setNotice("Gmail accepted the proposal email request. Delivery, reading and proposal response remain separate states.");
    }
  }

  async function convertAcceptedProposal() {
    const proposal = salesClose?.latestProposal;
    if (!proposal || proposal.effectiveStatus !== "accepted") return;
    if (!window.confirm("Convert this accepted prospect into a managed client while retaining the same Digital Twin, evidence and history?")) return;
    const result = await postCloseAction("convert-client", { proposalId: proposal.id });
    if (result) setNotice("Prospect converted in place to a managed client. No Growth Action or connector execution permission was changed.");
  }

  async function saveQuickService() {
    const amount = Number(quickServiceAmount);
    if (!quickServiceName.trim() || !Number.isFinite(amount) || amount < 0) {
      setNotice("Enter a service name and valid explicit EUR amount.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/agency/sales", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          command: "save-service",
          name: quickServiceName,
          description: "Evidence-backed implementation scope selected from the current Growth OS prospect findings.",
          currency: "EUR",
          priceType: "fixed",
          amount,
          billingCadence: "one-time",
          deliverables: ["Evidence review", "Prioritized implementation scope", "Execution plan", "Verification receipt"],
          eligibility: {
            orderable: true,
            countries: selected?.country ? [selected.country] : [],
            categories: [],
            goals: [],
            websiteState: "any",
            minimumBudget: amount,
            budgetCadence: "one-time",
          },
        }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Service could not be saved.");
      await refreshSelectedSalesClose();
      setNotice("Agency service saved. It can now be selected in this and future proposals.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Service could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  function toggleId(current: string[], id: string) {
    return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  }

  const currentIndex = selected ? (state?.prospects.findIndex((p) => p.id === selected.id) ?? -1) : -1;
  const next = currentIndex >= 0 && state ? state.prospects[currentIndex + 1] || null : null;
  const copy = selected ? prospectCopy(selected) : null;

  return (
    <main className="hosted-prospect-page">
      <header className="hosted-prospect-header">
        <div>
          <p className="eyebrow">HOSTED MOBILE PROSPECT PIPELINE</p>
          <h1>Prospects</h1>
          <p>Scout captures. Growth OS keeps the durable queue, follow-ups, suppression and outreach receipts.</p>
        </div>
        <div className="hosted-prospect-header-actions">
          <button className="button secondary" onClick={() => void syncScout(false).then(() => loadQueue(true))}>Sync Scout</button>
          <a className="button secondary" href="/app">Growth OS</a>
        </div>
      </header>

      <section className="hosted-prospect-card">
        <div className="hosted-prospect-row-top">
          <div>
            <h3>Gmail send-only delivery</h3>
            <p className="field-help">Growth OS can send only the email you review and approve. It does not read your inbox or detect replies.</p>
          </div>
          <div className="hosted-prospect-actions">
            {!gmail?.connected && <button className="primary" disabled={busy || gmail?.configured === false} onClick={() => void connectGmail()}>Connect Gmail</button>}
            {gmail?.connected && <button disabled={busy} onClick={() => void disconnectGmail()}>Disconnect</button>}
          </div>
        </div>
        {gmail?.connected && <p><b>{gmail.senderEmail}</b> · {gmail.sentOrCommittedToday}/{gmail.dailySendLimit} accepted or committed today · {gmail.remainingToday} remaining</p>}
        {gmail && !gmail.configured && <p className="hosted-prospect-warning">Google OAuth is not configured on this deployment yet.</p>}
        {gmail?.lastError && <p className="hosted-prospect-warning">{gmail.lastError}</p>}
      </section>

      {state && (
        <section className="hosted-prospect-summary">
          <article><span>Active</span><strong>{state.summary.active}</strong></article>
          <article><span>New</span><strong>{state.summary.new}</strong></article>
          <article><span>Follow-ups due</span><strong>{state.summary.dueFollowUps}</strong></article>
          <article><span>Proposals</span><strong>{state.summary.proposals}</strong></article>
          <article><span>Won</span><strong>{state.summary.won}</strong></article>
        </section>
      )}

      <div className="hosted-prospect-filters">
        <label><input type="checkbox" checked={includeClosed} onChange={(e) => setIncludeClosed(e.target.checked)} /> Show won/lost</label>
        <label><input type="checkbox" checked={includeSuppressed} onChange={(e) => setIncludeSuppressed(e.target.checked)} /> Show suppressed</label>
        {notice && <p role="status">{notice}</p>}
        {preparedDestination && <a href={preparedDestination} target="_blank" rel="noopener noreferrer">Open prepared destination</a>}
      </div>

      <div className="hosted-prospect-layout">
        <aside className="hosted-prospect-list" aria-label="Prospect queue">
          {!state && <p>Loading prospects…</p>}
          {state?.prospects.length === 0 && <p>No hosted prospects yet. Complete a Scout scan, then tap Sync Scout.</p>}
          {state?.prospects.map((prospect) => (
            <button
              key={prospect.id}
              type="button"
              className={prospect.id === selectedId ? "hosted-prospect-row selected" : "hosted-prospect-row"}
              onClick={() => setSelectedId(prospect.id)}
            >
              <span className="hosted-prospect-row-top"><b>{prospect.name}</b><em>{prospect.opportunityScore ?? "—"}</em></span>
              <small>{prospect.stage.replaceAll("-", " ")} · {prospect.contactPhone ? "phone" : "no phone"} · {prospect.contactEmail ? "email" : "no email"}</small>
              {prospect.followUpAt && <small>Follow-up: {new Date(prospect.followUpAt).toLocaleString()}</small>}
            </button>
          ))}
        </aside>

        <section className="hosted-prospect-detail">
          {!selected || !draft ? (
            <div className="hosted-prospect-empty"><h2>Select a prospect</h2><p>The highest-priority active lead will appear first.</p></div>
          ) : (
            <>
              <div className="hosted-prospect-detail-head">
                <div>
                  <p className="eyebrow">NEXT PROSPECT</p>
                  <h2>{selected.name}</h2>
                  <p>{selected.address || "Address not captured"}</p>
                </div>
                <div className="hosted-prospect-score"><span>Opportunity</span><strong>{selected.opportunityScore ?? "—"}</strong></div>
              </div>

              {selected.doNotContact && <div className="hosted-prospect-warning">Do not contact is active. Outreach actions are disabled.</div>}

              <div className="hosted-prospect-links">
                {safeHttpHref(selected.mapsUrl) && <a href={safeHttpHref(selected.mapsUrl)} target="_blank" rel="noreferrer">Google Maps ↗</a>}
                {safeHttpHref(selected.websiteUrl) && <a href={safeHttpHref(selected.websiteUrl)} target="_blank" rel="noreferrer">Website ↗</a>}
              </div>

              <section className="hosted-prospect-card">
                <h3>Contact now</h3>
                <div className="hosted-contact-grid">
                  <label>Business phone<input value={draft.contactPhone} onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })} placeholder="Public business phone" /></label>
                  <label>Business email<input type="email" value={draft.contactEmail} onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })} placeholder="Public business email" /></label>
                </div>
                <div className="hosted-prospect-actions">
                  <button disabled={selected.doNotContact || !draft.contactPhone} onClick={() => launch("call")}>☎ Call</button>
                  <button disabled={selected.doNotContact || !draft.contactPhone} onClick={() => launch("sms")}>SMS</button>
                  <button disabled={selected.doNotContact || !draft.contactPhone} onClick={() => launch("whatsapp")}>WhatsApp</button>
                  <button disabled={selected.doNotContact || !draft.contactEmail} onClick={() => launch("email")}>✉ Email app</button>
                  <button className="primary" disabled={busy || selected.doNotContact || !draft.contactEmail || !gmail?.connected || gmail.remainingToday <= 0} onClick={() => void sendViaGmail()}>Send via Gmail</button>
                </div>
                {gmail?.connected && <label>Automatic follow-up after accepted send
                  <select value={followUpDays} onChange={(e) => setFollowUpDays(Number(e.target.value))}>
                    <option value={0}>Do not schedule</option><option value={2}>2 days</option><option value={3}>3 days</option><option value={5}>5 days</option><option value={7}>7 days</option>
                  </select>
                </label>}
                <details>
                  <summary>Outreach copy & evidence</summary>
                  {copy && <div className="hosted-copy-grid">
                    <label>Subject<input value={draft.emailSubject} onChange={(e) => setDraft({ ...draft, emailSubject: e.target.value })} /></label>
                    <label>Email<textarea rows={8} value={draft.emailBody} onChange={(e) => setDraft({ ...draft, emailBody: e.target.value })} /></label>
                    <label>Message<textarea readOnly rows={4} value={copy.messageBody} /></label>
                    <label>Call opener<textarea readOnly rows={4} value={copy.callOpener} /></label>
                  </div>}
                  {selected.opportunityReasons.length > 0 && <ul>{selected.opportunityReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
                  {selected.contactProvenance.length > 0 && (
                    <div className="hosted-contact-sources">
                      <p className="field-help">Contact provenance ({selected.contactProvenance.length})</p>
                      <ul>
                        {selected.contactProvenance.slice(0, 8).map((entry, index) => {
                          const kind = safeText(entry.kind) || "contact";
                          const value = safeText(entry.value);
                          const label = safeText(entry.label) || `${kind} source`;
                          const sourceUrl = safeHttpHref(entry.sourceUrl);
                          return <li key={`${kind}:${value}:${index}`}>
                            <b>{label}:</b> {value || "value retained"}
                            {sourceUrl && <> · <a href={sourceUrl} target="_blank" rel="noreferrer">source ↗</a></>}
                          </li>;
                        })}
                      </ul>
                    </div>
                  )}
                </details>
              </section>

              <section className="hosted-prospect-card">
                <div className="hosted-prospect-row-top">
                  <div>
                    <p className="eyebrow">MOBILE SALES CLOSE</p>
                    <h3>Proposal & client conversion</h3>
                    <p className="field-help">The proposal reuses the canonical Digital Twin, current Strategy Compiler run and immutable public-evidence boundary. It does not approve implementation.</p>
                  </div>
                  <button disabled={busy} onClick={() => void refreshSelectedSalesClose()}>Refresh status</button>
                </div>

                {salesClose ? <>
                  <div className="hosted-prospect-warning" style={{ borderStyle: "solid" }}>
                    <b>{salesClose.materialization.linked ? "Digital Twin linked" : "Prospect not materialized yet"}</b>
                    <p>{salesClose.materialization.note}</p>
                  </div>
                  {!salesClose.materialization.linked && (
                    <div className="hosted-prospect-actions">
                      <button className="primary" disabled={busy || !salesClose.canApprove} onClick={() => void materializeForProposal()}>
                        Materialize + compile opportunities
                      </button>
                    </div>
                  )}

                  {!salesClose.catalog.length && (
                    <details open>
                      <summary>Set your first proposal service</summary>
                      <p className="field-help">Growth OS will not invent your price. Define it once and the catalog item can be reused for future prospects.</p>
                      <div className="hosted-contact-grid">
                        <label>Service name<input value={quickServiceName} onChange={(e) => setQuickServiceName(e.target.value)} /></label>
                        <label>One-time EUR price<input inputMode="decimal" value={quickServiceAmount} onChange={(e) => setQuickServiceAmount(e.target.value)} /></label>
                      </div>
                      <button disabled={busy || !salesClose.canApprove} onClick={() => void saveQuickService()}>Save service</button>
                    </details>
                  )}

                  {salesClose.catalog.length > 0 && (
                    <details open>
                      <summary>1. Select service scope</summary>
                      <div className="hosted-activity-list">
                        {salesClose.catalog.filter((service) => service.status === "active").map((service) => (
                          <label key={service.id} className="hosted-prospect-card" style={{ display: "block" }}>
                            <span><input type="checkbox" checked={proposalServiceIds.includes(service.id)} onChange={() => setProposalServiceIds(toggleId(proposalServiceIds, service.id))} /> <b>{service.name}</b></span>
                            <small>{service.priceType === "custom" || service.amount === null ? "Custom quote" : `${service.priceType === "from" ? "From " : ""}${service.amount} ${service.currency}`} · {service.billingCadence}</small>
                            {service.description && <p>{service.description}</p>}
                            {!service.recommendation.eligible && <small>Manual fit review: {service.recommendation.blockers.join(", ") || "service conditions"}</small>}
                          </label>
                        ))}
                      </div>
                    </details>
                  )}

                  {salesClose.opportunities.length > 0 && (
                    <details open>
                      <summary>2. Select evidence-backed opportunities</summary>
                      <div className="hosted-activity-list">
                        {salesClose.opportunities.map((opportunity) => (
                          <label key={opportunity.id} className="hosted-prospect-card" style={{ display: "block" }}>
                            <span><input type="checkbox" checked={proposalOpportunityIds.includes(opportunity.id)} onChange={() => setProposalOpportunityIds(toggleId(proposalOpportunityIds, opportunity.id))} /> <b>{opportunity.title}</b> {opportunity.isNextBest ? "· NEXT BEST" : ""}</span>
                            <small>Priority {Math.round(opportunity.priorityScore)} · evidence coverage {Math.round(opportunity.componentCoveragePercent)}%</small>
                            <p>{opportunity.reason}</p>
                          </label>
                        ))}
                      </div>
                    </details>
                  )}

                  <div className="hosted-prospect-actions">
                    <button className="primary" disabled={busy || !salesClose.canApprove || !salesClose.catalog.length} onClick={() => void prepareProposal()}>
                      Prepare immutable proposal
                    </button>
                  </div>

                  {salesClose.latestProposal && (
                    <div className="hosted-prospect-card">
                      <div className="hosted-prospect-row-top">
                        <div>
                          <b>{salesClose.latestProposal.proposalNumber}</b>
                          <p>{salesClose.latestProposal.title}</p>
                        </div>
                        <span className={`proposal-status ${salesClose.latestProposal.effectiveStatus}`}>{salesClose.latestProposal.effectiveStatus}</span>
                      </div>
                      <small>Valid until {new Date(salesClose.latestProposal.validUntil).toLocaleDateString()} · immutable proposal snapshot</small>
                      <div className="hosted-prospect-actions">
                        {["draft", "sent"].includes(salesClose.latestProposal.effectiveStatus) && (
                          <button disabled={busy || !salesClose.canApprove} onClick={() => void issueProposalLink()}>Create / rotate review link</button>
                        )}
                        {proposalReviewUrl && <a className="button secondary" href={proposalReviewUrl} target="_blank" rel="noreferrer">Open proposal ↗</a>}
                      </div>

                      {["draft", "sent"].includes(salesClose.latestProposal.effectiveStatus) && (
                        <details open>
                          <summary>3. Review & send proposal email</summary>
                          <p className="field-help">Use <code>{"{proposalUrl}"}</code> where the current revocable review link should appear. Growth OS creates a fresh link at send time.</p>
                          <label>Subject<input value={proposalSubject} onChange={(e) => setProposalSubject(e.target.value)} /></label>
                          <label>Email<textarea rows={9} value={proposalBody} onChange={(e) => setProposalBody(e.target.value)} /></label>
                          <button className="primary" disabled={busy || selected.doNotContact || !draft.contactEmail || !gmail?.connected || gmail.remainingToday <= 0 || !salesClose.canApprove} onClick={() => void sendProposalViaGmail()}>
                            Send proposal via Gmail
                          </button>
                        </details>
                      )}

                      {salesClose.latestProposal.effectiveStatus === "accepted" && (
                        <div>
                          <p><b>Proposal accepted.</b> Acceptance is commercial intent only; client conversion remains explicit.</p>
                          <button className="primary" disabled={busy || !salesClose.canApprove} onClick={() => void convertAcceptedProposal()}>Convert to managed client</button>
                        </div>
                      )}
                      {safeText(salesClose.lifecycle?.mode) === "managed-client" && salesClose.business?.id && (
                        <div className="hosted-prospect-actions">
                          <a className="button primary" href={`/clients/${encodeURIComponent(salesClose.business.id)}/onboarding`}>Open managed-client launch →</a>
                        </div>
                      )}
                      {salesClose.latestProposal.effectiveStatus === "declined" && (
                        <p className="hosted-prospect-warning">Proposal declined. Review the response note before changing scope or closing the lead.</p>
                      )}
                    </div>
                  )}
                </> : <p>Loading proposal state…</p>}
              </section>

              <section className="hosted-prospect-card">
                <h3>Pipeline & follow-up</h3>
                <div className="hosted-contact-grid">
                  <label>Stage<select value={draft.stage} onChange={(e) => setDraft({ ...draft, stage: e.target.value })}>
                    <option value="new">New</option><option value="contacted">Contacted</option><option value="proposal-draft">Proposal draft</option><option value="proposal-sent">Proposal sent</option><option value="proposal-accepted">Proposal accepted</option><option value="proposal-declined">Proposal declined</option><option value="won">Won</option><option value="lost">Lost</option>
                  </select></label>
                  <label>Owner<input value={draft.owner} onChange={(e) => setDraft({ ...draft, owner: e.target.value })} /></label>
                  <label>Outcome<input value={draft.outcome} onChange={(e) => setDraft({ ...draft, outcome: e.target.value })} placeholder="Interested / no answer / meeting booked" /></label>
                  <label>Follow-up<input type="datetime-local" value={draft.followUpAt} onChange={(e) => setDraft({ ...draft, followUpAt: e.target.value })} /></label>
                </div>
                <label>Next action<input value={draft.nextAction} onChange={(e) => setDraft({ ...draft, nextAction: e.target.value })} placeholder="Call tomorrow / send dossier / prepare proposal" /></label>
                <label>Notes<textarea rows={4} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
                <div className="hosted-prospect-actions">
                  <button className="primary" disabled={busy} onClick={() => void savePatch({
                    stage: draft.stage,
                    owner: draft.owner,
                    outcome: draft.outcome,
                    nextAction: draft.nextAction,
                    followUpAt: fromInputDateTime(draft.followUpAt),
                    notes: draft.notes,
                    contactEmail: draft.contactEmail,
                    contactPhone: draft.contactPhone,
                  }, "Lead update saved in Growth OS.")}>{busy ? "Saving…" : "Save update"}</button>
                  {next && <button onClick={() => setSelectedId(next.id)}>Next lead →</button>}
                  {!selected.doNotContact && <button className="danger-soft" onClick={() => {
                    if (window.confirm("Mark this prospect Do not contact? Outreach will be disabled in the hosted queue.")) {
                      void savePatch({ doNotContact: true, doNotContactReason: "operator-do-not-contact" }, "Do not contact saved.");
                    }
                  }}>Do not contact</button>}
                  {selected.doNotContact && <button onClick={() => void savePatch({ doNotContact: false }, "Do-not-contact suppression cleared.")}>Clear suppression</button>}
                </div>
              </section>

              <section className="hosted-prospect-card">
                <h3>Recent activity</h3>
                {emailDeliveries?.length ? <div className="hosted-activity-list">
                  {emailDeliveries.slice(0, 4).map((delivery) => <article key={delivery.id}>
                    <b>Email {delivery.status}</b>
                    <small>{new Date(delivery.requestedAt).toLocaleString()} · {delivery.senderEmail} → {delivery.recipientEmail}</small>
                    <p>{delivery.subject}</p>
                    {delivery.providerMessageId && <small>Gmail message ID: {delivery.providerMessageId}</small>}
                    {delivery.lastError && <p>{delivery.lastError}</p>}
                  </article>)}
                </div> : null}
                {!activities?.length && !emailDeliveries?.length && <p>No hosted activity yet.</p>}
                <div className="hosted-activity-list">
                  {activities?.slice(0, 12).map((activity) => <article key={activity.id}>
                    <b>{activity.activityType.replaceAll("-", " ")}</b>
                    <small>{new Date(activity.occurredAt).toLocaleString()} · {activity.outcome || activity.channel || "recorded"}</small>
                    {activity.note && <p>{activity.note}</p>}
                  </article>)}
                </div>
              </section>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
