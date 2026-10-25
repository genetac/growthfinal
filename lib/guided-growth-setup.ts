import type {
  AIRouterSummary,
  AssistedBlueprintAssetPack,
  Business,
  DossierPresentation,
  GuidedGrowthSetupPlan,
  GuidedSetupLayerKey,
  GuidedSetupStatus,
  GuidedSetupStep,
  InternalAIJobDraftReceipt,
  InternalAIJobRecipeId,
  ProviderConnectionCheck,
  ProviderConnectionSummary,
  ProviderMeasurement,
  UnifiedGrowthBlueprint,
} from "./types";

export const GUIDED_GROWTH_SETUP_VERSION = "10D-v1" as const;
export const GUIDED_GROWTH_SETUP_BOUNDARY =
  "Phase 10D is a universal post-scan setup and assisted-preparation layer. It may explain integrations, sequence manual setup, and prepare draft asset requirements from the Phase 10C Blueprint. It never treats AI output as evidence, stores secret values in the plan, guarantees ranking, changes DNS/GBP/website settings, sends outreach, publishes content, approves GrowthActions, authorizes Policy, starts workflows or claims verification.";

export type GuidedGrowthSetupInput = {
  surface?: 'workspace';
  researchRequestId?: string;
  business: Business;
  blueprint: UnifiedGrowthBlueprint;
  dossier?: DossierPresentation | null;
  providerConnections?: ProviderConnectionSummary[];
  connectionChecks?: ProviderConnectionCheck[];
  providerMeasurements?: ProviderMeasurement[];
  aiRouter?: AIRouterSummary | null;
  aiReceipts?: InternalAIJobDraftReceipt[];
  activity?: Array<{ businessId?: string | null; action: string; detail: string; createdAt: string }>;
  compiledAt?: string;
};

const clean = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const lower = (value: unknown) => clean(value).toLowerCase();
const uniq = <T,>(items: T[]) => [...new Set(items)];

const LAYER_LABELS: Record<GuidedSetupLayerKey, string> = {
  "scan-evidence": "1 · Scan & canonical evidence",
  "ai-review": "2 · AI review & synthesis",
  "research-providers": "3 · Search / competitor data providers",
  "search-console": "4 · Google Search Console",
  analytics: "5 · Analytics & conversion measurement",
  "business-profile": "6 · Google Business Profile / Maps",
  "website-cms": "7 · Website / CMS implementation",
  "technical-platform": "8 · Technical platform / DNS",
  "content-system": "9 · Content production system",
  "authority-system": "10 · Authority / backlink workflow",
  "measurement-loop": "11 · Re-scan / verification / learning",
};

function providerConnected(connections: ProviderConnectionSummary[], id: string) {
  return connections.some((row) => row.providerId === id && row.status === "connected");
}

function providerCheckReady(checks: ProviderConnectionCheck[], ids: string[]) {
  const rows = checks.filter((row) => ids.includes(row.providerId));
  return rows.some((row) => ["connected", "available", "ok", "ready"].includes(lower(row.status)));
}

function measurementObserved(measurements: ProviderMeasurement[], ids: string[]) {
  return measurements.some((row) => ids.includes(row.providerId) && row.evidenceState !== "not-measured");
}

function status(required: boolean, complete: boolean, blockers: string[] = [], ready = false): GuidedSetupStatus {
  if (complete) return "complete";
  if (blockers.length) return "blocked";
  if (ready) return "ready";
  return required ? "needs-setup" : "optional";
}

function step(input: Omit<GuidedSetupStep, "id" | "layerLabel"> & { seed: string }): GuidedSetupStep {
  return {
    ...input,
    id: `setup_${input.layer}_${input.seed}`.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase(),
    layerLabel: LAYER_LABELS[input.layer],
  };
}

function recipesForArea(area: string): InternalAIJobRecipeId[] {
  if (area === "competitor") return ["competitor_analysis"];
  if (area === "search-intent") return ["keyword_intent_cluster", "content_gap"];
  if (area === "website") return ["page_blueprint"];
  if (area === "content") return ["article_brief", "content_creation"];
  if (area === "authority") return ["backlink_qualification"];
  if (area === "local-geo") return ["gbp_content"];
  if (area === "technical") return ["technical_qa"];
  if (area === "measurement" || area === "conversion") return ["outcome_review"];
  return [];
}

function assetsForAction(action: UnifiedGrowthBlueprint["actions"][number]): AssistedBlueprintAssetPack["assets"] {
  const result: AssistedBlueprintAssetPack["assets"] = [];
  const add = (key: string, label: string, purpose: string, preparationMode: "deterministic" | "ai-draft" | "manual-input", requiredEvidence: string[] = []) => {
    result.push({ key, label, purpose, preparationMode, requiredEvidence });
  };

  add("implementation-checklist", "Exact implementation checklist", "Convert the Blueprint manual steps into a tick-by-tick phone completion list.", "deterministic", action.evidenceRefs);
  add("verification-sheet", "Verification sheet", "Keep the expected postcondition and re-scan checks beside the implementation steps.", "deterministic", action.evidenceRefs);

  if (["website", "search-intent", "content"].includes(action.area)) {
    add("page-brief", "Page / article blueprint", "Define intent, H1/H2/H3 structure, sections, entities, internal links and CTA before writing.", "ai-draft", action.evidenceRefs);
    add("metadata", "Title + meta + heading variants", "Prepare evidence-safe search snippets and page hierarchy without publishing.", "ai-draft", action.evidenceRefs);
    add("internal-links", "Internal-link map", "Specify source pages, target destination and contextual anchor intent.", "deterministic", action.evidenceRefs);
  }
  if (action.area === "content") {
    add("draft", "Evidence-bound content draft", "Prepare a human-reviewable article/page/FAQ draft using only supported facts.", "ai-draft", action.evidenceRefs);
    add("image-brief", "Image requirements", "List the real photographs/graphics and ALT-purpose needed for the asset.", "deterministic", action.evidenceRefs);
  }
  if (["technical", "local-geo", "website"].includes(action.area)) {
    add("schema", "Schema / structured-data draft", "Prepare JSON-LD or exact structured-data requirements where appropriate.", "ai-draft", action.evidenceRefs);
  }
  if (action.area === "local-geo") {
    add("gbp-fields", "GBP correction worksheet", "Prepare exact owner-approved field values to paste manually into GBP.", "deterministic", action.evidenceRefs);
    add("gbp-draft", "GBP post / description draft", "Prepare local-profile copy without publishing it.", "ai-draft", action.evidenceRefs);
  }
  if (action.area === "authority") {
    add("qualification", "Backlink / publisher qualification sheet", "Record topical/local relevance, legitimacy, destination and rejection reasons.", "deterministic", action.evidenceRefs);
    add("outreach", "Manual outreach draft", "Prepare a value-led email/message for human review and manual sending.", "ai-draft", action.evidenceRefs);
    add("linkable-asset", "Linkable asset brief", "Design the page/resource that gives the publisher a legitimate reason to cite the business.", "ai-draft", action.evidenceRefs);
  }
  if (["conversion", "measurement"].includes(action.area)) {
    add("tracking", "GA4 / outcome-event specification", "Define the event name, trigger, parameters and verification procedure.", "deterministic", action.evidenceRefs);
  }
  if (action.area === "technical") {
    add("technical-fix", "Technical correction specification", "State affected URL/configuration, expected corrected state, rollback note and QA test.", "deterministic", action.evidenceRefs);
  }
  return result;
}

function compileAssetPacks(blueprint: UnifiedGrowthBlueprint): AssistedBlueprintAssetPack[] {
  const actions = blueprint.actionAuthority?.mode === "canonical"
    ? blueprint.actions.filter((action) => action.actionAuthority === "canonical-growth-action")
    : blueprint.actions;
  return actions.map((action) => ({
    id: `assetpack_${action.id}`,
    blueprintActionId: action.id,
    title: action.title,
    area: action.area,
    priority: action.priority,
    state: action.blockers.length ? "blocked" : action.evidenceRefs.length || action.sourceUrls.length ? "ready-to-prepare" : "needs-evidence",
    recommendedRecipeIds: recipesForArea(action.area),
    assets: assetsForAction(action),
    manualCompletion: action.manualSteps,
    verification: action.verification,
    boundary: action.actionAuthority === "canonical-growth-action"
      ? `This preparation pack is bound to canonical GrowthAction ${action.canonicalGrowthActionId} from Strategy Compiler run ${action.compilerRunId}. A human may apply it manually, or the same exact canonical action may later enter Policy/Approval/Workflow.`
      : "Compatibility-only preparation pack. It has no canonical GrowthAction execution authority.",
  }));
}

export function compileGuidedGrowthSetup(input: GuidedGrowthSetupInput): GuidedGrowthSetupPlan {
  const compiledAt = input.compiledAt || new Date().toISOString();
  const connections = input.providerConnections || [];
  const checks = input.connectionChecks || [];
  const measurements = input.providerMeasurements || [];
  const receipts = (input.aiReceipts || []).filter((row) => row.businessId === input.business.id && row.status === "succeeded");
  const importedAiReviews = (input.activity || []).filter((row) => (!row.businessId || row.businessId === input.business.id) && row.action === "extension-ai-review-imported-v10d");
  const scanComplete = input.surface === 'workspace' ? Boolean(input.dossier?.metadata?.scanId) : Boolean(input.dossier?.metadata?.scanId || input.blueprint.actions.length || input.blueprint.evidenceCoveragePercent > 0);
  const aiRouterReady = Boolean(input.aiRouter?.routes?.some((row) => row.enabled && row.status === "connected" && row.hasCredential));
  const gscConnected = providerConnected(connections, "search-console") || providerCheckReady(checks, ["search-console"]);
  const gbpConnected = providerConnected(connections, "business-profile") || providerCheckReady(checks, ["business-profile"]);
  const researchProviderReady = providerCheckReady(checks, ["dataforseo", "serpapi", "valueserp", "pagespeed"]) || measurementObserved(measurements, ["dataforseo", "serpapi", "valueserp", "pagespeed"]);
  const analyticsEvidence = measurementObserved(measurements, ["ga4", "analytics", "google-analytics"]);
  const hasWebsite = Boolean(clean(input.business.website || input.dossier?.identity.website));
  const contentReady = input.blueprint.contentRecommendations.length > 0 || input.blueprint.actions.some((row) => row.area === "content" || row.area === "search-intent");
  const authorityReady = input.blueprint.authorityOpportunities.length > 0 || input.blueprint.actions.some((row) => row.area === "authority");

  const steps: GuidedSetupStep[] = [
    step({ seed:"scan", layer:"scan-evidence", title:"Complete one-business scan and lock source-bound evidence", status: status(true, scanComplete), required:true, why:"Every later SEO/GEO/content/backlink recommendation must trace to a real observation or measured provider result.", whatItUnlocks:["Unified Dossier", "Growth Blueprint", "competitor/search/content gap analysis"], phoneSteps:["Open the target business in Scout/Maps or run the website scan.", "Confirm the selected business identity before analysis.", "Finish the deterministic scan and save it to Growth OS.", "Open the Unified Dossier and confirm source URLs / missing-evidence labels."], verification:["A scan ID/evidence snapshot exists.", "The active business identity is correct.", "Unknown metrics remain unavailable rather than zero."], routeHint:"/mobile?tab=research", providerIds:[], blockers:scanComplete?[]:["No completed evidence-backed scan is available yet."], evidenceRefs:input.blueprint.actions.flatMap((row)=>row.evidenceRefs).slice(0,20), manualFallback:"If Scout cannot capture a specific fact, use Phone evidence capture with the public source URL." }),
    step({ seed:"ai", layer:"ai-review", title:"Run AI review only after evidence is locked", status: status(false, receipts.length>0 || importedAiReviews.length>0, aiRouterReady || importedAiReviews.length ? []:["No server AI Router route is connected and no imported final AI review is available."], scanComplete && (aiRouterReady || importedAiReviews.length>0)), required:false, why:"AI can synthesize evidence, expose missing questions and prepare drafts, but it must never replace or upgrade the underlying evidence.", whatItUnlocks:["competitor synthesis", "keyword intent clustering", "content gaps", "page/article briefs", "technical QA summaries"], phoneSteps:["Open AI Drafts for the active business.", "Choose a recipe relevant to the current Blueprint action.", "Review the structured output against source evidence.", "Use the result as analysis/draft input only; never as canonical proof."], verification:["AI Router route is connected when AI is used.", "Draft receipt validation passed.", "AI output is still marked canonicalEvidence=false and externalMutation=forbidden."], routeHint:"/mobile?tab=ai-drafts", providerIds:["ai-router"], blockers:aiRouterReady || importedAiReviews.length?[]:["Connect a server AI provider, enable Scout device AI, import a completed Scout final AI review, or continue without AI."], evidenceRefs:receipts.flatMap((row)=>row.provenance.evidenceClaimIds).slice(0,20), manualFallback:"All Blueprint cards remain usable manually without an AI provider." }),
    step({ seed:"research", layer:"research-providers", title:"Connect measured search / SERP / PageSpeed data only when it adds decision value", status: status(false, researchProviderReady, [], scanComplete), required:false, why:"Provider APIs can quantify keyword demand, SERP/competitor observations and performance without turning guesses into metrics.", whatItUnlocks:["measured keyword volumes where licensed", "repeatable SERP evidence", "PageSpeed measurements", "stronger competitor prioritization"], phoneSteps:["Open Connections / research-provider setup.", "Choose one provider first; DataForSEO can cover many search-data needs.", "Store credentials server-side only.", "Run the connection test before buying/using more credits.", "Re-run only the Blueprint measurements that need quantified evidence."], verification:["Connection test is successful.", "Provider measurements show evidenceState measured/observed.", "Costs/credits are bounded before broad research."], routeHint:"/app?view=controls", providerIds:["dataforseo","serpapi","valueserp","pagespeed"], blockers:[], evidenceRefs:[], manualFallback:"Manual Google/Maps/browser observations remain valid supported evidence; unmeasured volume/traffic/authority stays unavailable." }),
    step({ seed:"gsc", layer:"search-console", title:"Connect Search Console for first-party query/page evidence", status: status(false, gscConnected, hasWebsite?[]:["A canonical website/domain is not yet known."], hasWebsite), required:false, why:"Search Console shows how the real site is being discovered and which pages/queries already have first-party search evidence.", whatItUnlocks:["query/page evidence", "indexation diagnostics", "post-change search observation"], phoneSteps:["Verify the Domain property in the business owner's Google account.", "Grant delegated access instead of sharing passwords.", "Open Sources → Search Console and authorize the business owner account.", "Select the correct property.", "Sync query/page evidence before interpreting keyword priorities."], verification:["Correct canonical property selected.", "Connection status is connected.", "Query/page observations have real dates and source provenance."], routeHint:"/app?view=controls", providerIds:["search-console"], blockers:hasWebsite?[]:["Set/confirm canonical website first."], evidenceRefs:[], manualFallback:"Use manual search observations until GSC access exists; do not infer impressions/clicks/position." }),
    step({ seed:"analytics", layer:"analytics", title:"Define and connect business-outcome measurement", status: status(false, analyticsEvidence, [], hasWebsite), required:false, why:"The Blueprint should ultimately optimize bookings/leads/calls/sales, not only search visibility.", whatItUnlocks:["conversion baseline", "post-change outcome windows", "business-level learning"], phoneSteps:["Define the primary outcome event first (booking, call, qualified lead, sale, etc.).", "Create/confirm GA4 or another first-party measurement property.", "Add the required event specification from the Asset Pack.", "Test the event from the phone before interpreting results."], verification:["Primary outcome is named.", "Test event is observed.", "Baseline/window dates are recorded."], routeHint:"/app?view=controls", providerIds:["ga4","analytics"], blockers:[], evidenceRefs:[], manualFallback:"Record owner-supported outcomes manually until first-party analytics is connected; keep source and date." }),
    step({ seed:"gbp", layer:"business-profile", title:"Connect or manually audit Google Business Profile / Maps", status: status(false, gbpConnected, [], scanComplete), required:false, why:"Local entity consistency, categories, hours, reviews, photos and action paths strongly affect local discovery and customer trust.", whatItUnlocks:["profile-field audit", "review evidence", "GBP post drafts", "local consistency checks"], phoneSteps:["Keep the owner as primary owner of the profile.", "Grant delegated manager access where appropriate.", "Authorize the Business Profile connection in Growth OS.", "Select the exact location.", "Use the Blueprint correction worksheet before changing fields manually."], verification:["Exact location selected.", "Connection is connected when API mode is used.", "Website/phone/address/hours match owner-approved facts."], routeHint:"/app?view=controls", providerIds:["business-profile"], blockers:[], evidenceRefs:[], manualFallback:"All GBP/Maps corrections can be completed manually using the Blueprint worksheet and then re-scanned." }),
    step({ seed:"website", layer:"website-cms", title:"Choose manual website implementation or governed CMS/API handoff", status: status(true, hasWebsite, [], true), required:true, why:"Every keyword/content/technical Blueprint action needs a canonical destination and a clear way to apply changes.", whatItUnlocks:["page creation", "metadata/schema fixes", "internal linking", "conversion corrections"], phoneSteps:["Confirm the canonical website and ownership/access model.", "If no API/CMS connector is available, keep the action in Guidance/Assisted mode.", "Use the Asset Pack to prepare exact copy/code/settings.", "Apply manually in the website admin/deployment system.", "Re-scan the public URL after the change."], verification:["Canonical URL is known.", "Manual/admin access path is documented.", "Changed public URL can be independently re-observed."], routeHint:"/app?view=dossier", providerIds:["wordpress","website"], blockers:[], evidenceRefs:[], manualFallback:"Manual implementation is a first-class path; no connector is required for the Blueprint to be useful." }),
    step({ seed:"platform", layer:"technical-platform", title:"Prepare DNS / hosting / schema / technical correction checklist", status: status(false, hasWebsite, [], scanComplete), required:false, why:"Technical barriers can prevent otherwise strong content/entity work from being crawlable, indexable, fast or unambiguous.", whatItUnlocks:["canonical/redirect fixes", "robots/sitemap QA", "schema", "performance corrections"], phoneSteps:["Open Technical Blueprint actions.", "Copy the exact affected URL/configuration and expected corrected state.", "Keep DNS/hosting credentials with the owner; use delegated access when possible.", "Apply the correction manually only after confirming rollback steps.", "Re-run HTTP/schema/PageSpeed/indexability verification."], verification:["Expected corrected state is directly observed.", "No unrelated DNS/site regression is introduced.", "Rollback instructions exist for risky changes."], routeHint:"/app?view=dossier", providerIds:["cloudflare","pagespeed"], blockers:[], evidenceRefs:[], manualFallback:"Growth OS can generate the exact instructions/config snippets while the operator performs the change in Cloudflare/hosting manually." }),
    step({ seed:"content", layer:"content-system", title:"Turn keyword + competitor + authority gaps into a prioritized publication system", status: status(true, contentReady, scanComplete?[]:["Complete the evidence-backed scan first."], contentReady), required:true, why:"The goal is not to publish a quota of generic articles; it is to create the destinations and knowledge assets that current evidence says the business is missing.", whatItUnlocks:["landing-page briefs", "article briefs/drafts", "FAQ/entity coverage", "internal-link architecture"], phoneSteps:["Open Blueprint → Content recommendations.", "Choose the highest-value recommendation that maps to a real business outcome.", "Prepare the Asset Pack and AI draft if useful.", "Fact-check against approved business evidence.", "Publish manually, then re-scan and measure."], verification:["Each asset has a target intent/destination/CTA.", "Unsupported claims are removed.", "Internal links and indexability are verified."], routeHint:"/app?view=dossier", providerIds:["ai-router"], blockers:scanComplete?[]:["Scan evidence is required."], evidenceRefs:input.blueprint.keywords.flatMap((row)=>row.evidenceRefs).slice(0,20), manualFallback:"Write/edit manually from the deterministic brief if AI is not connected." }),
    step({ seed:"authority", layer:"authority-system", title:"Qualify backlinks/citations as relationships, not raw metrics", status: status(false, authorityReady, [], scanComplete), required:false, why:"Relevant local/topical corroboration can strengthen discovery and trust, but only legitimate sources should become outreach candidates.", whatItUnlocks:["publisher qualification", "linkable asset planning", "manual outreach drafts", "placement verification"], phoneSteps:["Open every candidate source before outreach.", "Reject irrelevant, paid-link, inactive or low-quality candidates.", "Choose the best destination/linkable asset.", "Prepare a value-led outreach draft.", "Send manually and verify any eventual placement independently."], verification:["Candidate relevance/legitimacy recorded.", "Public contact route is real.", "Any claimed backlink/citation exists at an observed URL."], routeHint:"/app?view=dossier", providerIds:["dataforseo","ahrefs","semrush"], blockers:[], evidenceRefs:[], manualFallback:"Manual qualification works without authority APIs; DR/traffic stays unavailable unless a measured provider supplies it." }),
    step({ seed:"loop", layer:"measurement-loop", title:"Close every manual action with re-scan → evidence → remaining-gap update", status: status(true, false, [], scanComplete), required:true, why:"A checklist is only useful if Growth OS can tell whether the public system actually changed and what remains.", whatItUnlocks:["completion evidence", "updated Blueprint", "next-best research/action", "later closed-loop learning"], phoneSteps:["After applying one change, open the public destination from the phone.", "Re-scan or record the changed fact with its source URL.", "Confirm the Blueprint completion matrix updates from evidence.", "If the result is still missing, keep the action open and follow the verification checklist.", "Only later use real business outcomes to judge impact."], verification:["Changed public state is observed.", "The action is not marked complete from intention alone.", "Business outcome and causal attribution remain separate."], routeHint:"/mobile?tab=research", providerIds:[], blockers:[], evidenceRefs:[], manualFallback:"Phone evidence capture can close the observation loop when an automated scanner cannot verify the exact field." }),
  ];

  if (input.surface === 'workspace') {
    const dossier = '/app?view=analysis&businessId=' + encodeURIComponent(input.business.id);
    const controls = '/app/advanced?view=controls&businessId=' + encodeURIComponent(input.business.id);
    for (const item of steps) {
      item.routeHint = item.layer === 'scan-evidence' ? '/app?view=scan' + (input.researchRequestId ? '&requestId=' + encodeURIComponent(input.researchRequestId) : '') : item.layer === 'ai-review' ? dossier + '#ud-analysis' : item.layer === 'research-providers' ? '/settings' : ['search-console','analytics','business-profile','website-cms','technical-platform'].includes(item.layer) ? controls : dossier + (item.layer === 'authority-system' ? '#ud-authority' : item.layer === 'content-system' ? '#ud-website' : '#ud-research');
      item.phoneSteps = item.phoneSteps.map(text => text.replace(/Scout\/Maps|Scout/gi,'Growth OS').replace(/Phone evidence capture|Phone evidence|phone evidence capture/gi,'observed-source capture'));
      if (item.layer === 'scan-evidence') item.phoneSteps = ['Open the Growth OS research desk.','Search for a business, an area, or a website.','Confirm the exact business. Public research starts automatically.','Read the evidence and plans in this unified dossier.'];
      if (item.layer === 'ai-review') item.phoneSteps = ['Configure and verify a primary model in AI Router.','Open Saved plans and optional AI analysis in this dossier.','Generate keyword/content ideas or review the full plan.','Review the saved draft against its source evidence.'];
      if (item.layer === 'measurement-loop') item.phoneSteps = ['After an approved change, open this dossier.','Press Re-scan public evidence.','Follow the persisted research job until its new scan and plans are saved.','Compare the observed changes. Old Maps observations keep their original dates.','Use authorized first-party measurements for business outcomes.'];
    }
  }
  const byLayer = new Map<GuidedSetupLayerKey, GuidedSetupStep[]>();
  for (const item of steps) byLayer.set(item.layer, [...(byLayer.get(item.layer) || []), item]);
  const layerOrder = Object.keys(LAYER_LABELS) as GuidedSetupLayerKey[];
  const layers = layerOrder.map((key) => {
    const layerSteps = byLayer.get(key) || [];
    const required = layerSteps.some((row) => row.required);
    const layerStatus: GuidedSetupStatus = layerSteps.every((row) => row.status === "complete") ? "complete"
      : layerSteps.some((row) => row.status === "blocked") ? "blocked"
      : layerSteps.some((row) => row.status === "ready") ? "ready"
      : required ? "needs-setup" : "optional";
    return { key, label: LAYER_LABELS[key], status: layerStatus, required, reason: layerSteps[0]?.why || "", steps: layerSteps };
  });

  const nextSetupSteps = steps
    .filter((row) => row.status !== "complete")
    .sort((a,b) => Number(b.required) - Number(a.required) || ["blocked","needs-setup","ready","optional"].indexOf(a.status) - ["blocked","needs-setup","ready","optional"].indexOf(b.status))
    .slice(0,6);
  const assetPacks = compileAssetPacks(input.blueprint);
  const requiredSetupRemaining = steps.filter((row) => row.required && row.status !== "complete").length;
  const optionalSetupRemaining = steps.filter((row) => !row.required && row.status !== "complete").length;

  return {
    schemaVersion: 1,
    modeVersion: GUIDED_GROWTH_SETUP_VERSION,
    compiledAt,
    businessId: input.business.id,
    businessName: input.business.name,
    scanState: scanComplete ? "scan-complete" : "not-scanned",
    aiReviewState: importedAiReviews.length || receipts.length >= 2 ? "review-ready" : receipts.length ? "drafts-available" : "not-available",
    summary: {
      completeLayers: layers.filter((row) => row.status === "complete").length,
      totalLayers: layers.length,
      requiredSetupRemaining,
      optionalSetupRemaining,
      assetPacksReady: assetPacks.filter((row) => row.state === "ready-to-prepare").length,
      assetPacksBlocked: assetPacks.filter((row) => row.state !== "ready-to-prepare").length,
    },
    layers,
    nextSetupSteps,
    assetPacks,
    aiReviewOverlay: {
      draftReceiptCount: receipts.length + importedAiReviews.length,
      recipes: uniq([...receipts.map((row) => row.recipeId), ...(importedAiReviews.length ? ["scout_final_ai_review"] : [])]),
      rule: "AI review is a non-authoritative overlay. It can recommend questions, drafts and prioritization checks, but it cannot create evidence or increase evidence confidence by itself.",
    },
    universalRule: "This plan is business-agnostic: scan one selected business, preserve observed/measured truth, compile the same Blueprint/Setup layers, and adapt only the evidence, business outcomes, market, competitors, queries, assets and access state.",
    boundary: GUIDED_GROWTH_SETUP_BOUNDARY,
  };
}
