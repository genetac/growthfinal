import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  businessProfileReviews,
  deliveryJobs,
  executionWorkflows,
  managedSiteReleases,
  managedSites,
  websiteRevisions,
} from "@/db/schema";
import { resolveGoogleBusinessProfileCredential } from "./google-business-profile-connections";
import { getWordPressMedia, getWordPressResource, resolveWordPressCredential, wordPressSnapshotMatchesPayload, type WordPressMediaBinding, type WordPressMutationPayload, type WordPressResourceType, type WordPressSemanticMapping } from "./wordpress-managed";
import {
  collectSurgicalWebsiteEvidence,
  getGoogleBusinessProfilePost,
  getGoogleBusinessProfileReview,
  getWordPressPost,
} from "./providers";
import { websiteEvidenceClaims } from "./website-evidence";
import type { VerificationCheck, VerificationObservationKind } from "./verification-engine";

export type VerificationObservationResult = {
  verifierType: VerificationObservationKind;
  observation: Record<string, unknown>;
  checks: VerificationCheck[];
  sourceUrl?: string;
  provenance: "first-party-measured" | "google-first-party" | "direct-observation" | "calculated";
  provider: string;
  observedAt: string;
  note: string;
};

type VerificationObserverInput = {
  workspaceId: string;
  businessId: string;
  businessWebsite: string;
  workflow: {
    id: string;
    actionType: string;
    connectorId: string;
    input: Record<string, unknown>;
    result: Record<string, unknown>;
    startedAt?: string | null;
    completedAt?: string | null;
  };
  action: {
    target: string;
    verificationPlan: Record<string, unknown>;
    implementation?: Record<string, unknown>;
  };
  verifierType: VerificationObservationKind;
};

const text = (value: unknown) => String(value ?? "").trim();
const normalizedText = (value: unknown) => text(value).replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
const sameText = (a: unknown, b: unknown) => normalizedText(a) === normalizedText(b);
const pass = (id: string, label: string, expected: unknown, observed: unknown, note = ""): VerificationCheck => ({ id, label, state: "pass", required: true, expected, observed, note });
const fail = (id: string, label: string, expected: unknown, observed: unknown, note = ""): VerificationCheck => ({ id, label, state: "fail", required: true, expected, observed, note });
const unknown = (id: string, label: string, expected: unknown, observed: unknown, note = ""): VerificationCheck => ({ id, label, state: "unknown", required: true, expected, observed, note });
const optional = (id: string, label: string, expected: unknown, observed: unknown, note = ""): VerificationCheck => ({ id, label, state: "not-applicable", required: false, expected, observed, note });
const checkEqual = (id: string, label: string, expected: unknown, observed: unknown, note = "") =>
  sameText(expected, observed) ? pass(id, label, expected, observed, note) : fail(id, label, expected, observed, note);

function canonicalStructured(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalStructured);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonicalStructured(item)]));
  return value;
}
const sameStructured = (a: unknown, b: unknown) => JSON.stringify(canonicalStructured(a)) === JSON.stringify(canonicalStructured(b));
const checkStructured = (id: string, label: string, expected: unknown, observed: unknown, note = "") =>
  sameStructured(expected, observed) ? pass(id, label, expected, observed, note) : fail(id, label, expected, observed, note);
const normalizedUrl = (value: unknown, base = "") => { try { const u = new URL(text(value), base || undefined); u.hash = ""; return u.toString().replace(/\/$/, ""); } catch { return text(value).replace(/\/$/, ""); } };
function decodeAnchorText(value: string) { return value.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim(); }
function exactPublicAnchorObserved(html: string, baseUrl: string, expectedHref: string, expectedAnchor: string) {
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = match[1].match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1] || "";
    if (normalizedUrl(href.replace(/&amp;/gi, "&"), baseUrl) !== normalizedUrl(expectedHref, baseUrl)) continue;
    if (normalizedText(decodeAnchorText(match[2])) === normalizedText(expectedAnchor)) return true;
  }
  return false;
}

async function observeManagedSite(input: VerificationObserverInput): Promise<VerificationObservationResult> {
  const db = getDb();
  const workflowInput = input.workflow.input;
  const result = input.workflow.result;
  const observedAt = new Date().toISOString();
  const checks: VerificationCheck[] = [];
  let observation: Record<string, unknown> = {};

  if (input.workflow.actionType === "website.release.prepare") {
    const releaseId = text(result.releaseId);
    const expectedRevisionId = text(workflowInput.websiteRevisionId);
    const release = releaseId ? await db.query.managedSiteReleases.findFirst({ where: and(eq(managedSiteReleases.id, releaseId), eq(managedSiteReleases.businessId, input.businessId)) }) : null;
    observation = release ? { ...release } : { releaseId, found: false };
    checks.push(release ? pass("release-exists", "Prepared release exists", releaseId, release.id) : fail("release-exists", "Prepared release exists", releaseId, null));
    checks.push(release ? checkEqual("release-revision", "Prepared release references the intended immutable revision", expectedRevisionId, release.websiteRevisionId) : unknown("release-revision", "Prepared release references the intended immutable revision", expectedRevisionId, null));
    checks.push(release && release.status !== "failed" ? pass("release-state", "Prepared release remains a valid release record", "not failed", release.status) : release ? fail("release-state", "Prepared release remains a valid release record", "not failed", release.status) : unknown("release-state", "Prepared release remains a valid release record", "not failed", null));
  } else if (input.workflow.actionType === "website.release.activate") {
    const releaseId = text(workflowInput.releaseId || result.releaseId);
    const release = releaseId ? await db.query.managedSiteReleases.findFirst({ where: and(eq(managedSiteReleases.id, releaseId), eq(managedSiteReleases.businessId, input.businessId)) }) : null;
    const site = release ? await db.query.managedSites.findFirst({ where: eq(managedSites.id, release.managedSiteId) }) : null;
    const revision = release ? await db.query.websiteRevisions.findFirst({ where: eq(websiteRevisions.id, release.websiteRevisionId) }) : null;
    observation = { release: release || null, site: site || null, revision: revision || null };
    checks.push(site && site.activeReleaseId === releaseId ? pass("active-release", "Managed site points to the activated release", releaseId, site.activeReleaseId) : fail("active-release", "Managed site points to the activated release", releaseId, site?.activeReleaseId ?? null));
    checks.push(release?.status === "active" ? pass("release-active", "Release is active", "active", release.status) : fail("release-active", "Release is active", "active", release?.status ?? null));
    checks.push(revision?.status === "deployed" ? pass("revision-deployed", "Release revision is deployed", "deployed", revision.status) : fail("revision-deployed", "Release revision is deployed", "deployed", revision?.status ?? null));
  } else if (input.workflow.actionType === "website.release.rollback") {
    const sourceWorkflowId = text(workflowInput.sourceWorkflowId);
    const sourceActionId = text(workflowInput.sourceActionId);
    const sourceActionContractHash = text(workflowInput.sourceActionContractHash);
    const sourceReleaseId = text(workflowInput.sourceReleaseId);
    const targetReleaseId = text(workflowInput.targetReleaseId || result.targetReleaseId);
    const targetWebsiteRevisionId = text(workflowInput.targetWebsiteRevisionId);
    const rollbackReleaseId = text(result.rollbackReleaseId);
    const sourceWorkflow = sourceWorkflowId ? await db.query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, sourceWorkflowId), eq(executionWorkflows.businessId, input.businessId)) }) : null;
    const sourceRelease = sourceReleaseId ? await db.query.managedSiteReleases.findFirst({ where: and(eq(managedSiteReleases.id, sourceReleaseId), eq(managedSiteReleases.businessId, input.businessId)) }) : null;
    const target = targetReleaseId ? await db.query.managedSiteReleases.findFirst({ where: and(eq(managedSiteReleases.id, targetReleaseId), eq(managedSiteReleases.businessId, input.businessId)) }) : null;
    const site = target ? await db.query.managedSites.findFirst({ where: eq(managedSites.id, target.managedSiteId) }) : null;
    const active = site?.activeReleaseId ? await db.query.managedSiteReleases.findFirst({ where: eq(managedSiteReleases.id, site.activeReleaseId) }) : null;
    const revision = active ? await db.query.websiteRevisions.findFirst({ where: eq(websiteRevisions.id, active.websiteRevisionId) }) : null;
    observation = {
      sourceWorkflow: sourceWorkflow ? { id: sourceWorkflow.id, actionId: sourceWorkflow.actionId, actionType: sourceWorkflow.actionType, state: sourceWorkflow.state } : null,
      sourceRelease: sourceRelease || null,
      target: target || null,
      site: site || null,
      activeRelease: active || null,
      revision: revision || null,
    };
    checks.push(sourceWorkflow && sourceWorkflow.actionId === sourceActionId && sourceWorkflow.actionType === "website.release.activate" && (!sourceActionContractHash || sourceWorkflow.actionContractHash === sourceActionContractHash) ? pass("rollback-source-workflow", "Rollback references the exact source activation workflow", { sourceWorkflowId, sourceActionId, sourceActionContractHash, actionType: "website.release.activate" }, { sourceWorkflowId: sourceWorkflow.id, sourceActionId: sourceWorkflow.actionId, sourceActionContractHash: sourceWorkflow.actionContractHash, actionType: sourceWorkflow.actionType }) : fail("rollback-source-workflow", "Rollback references the exact source activation workflow", { sourceWorkflowId, sourceActionId, sourceActionContractHash, actionType: "website.release.activate" }, sourceWorkflow ? { sourceWorkflowId: sourceWorkflow.id, sourceActionId: sourceWorkflow.actionId, sourceActionContractHash: sourceWorkflow.actionContractHash, actionType: sourceWorkflow.actionType } : null));
    checks.push(sourceRelease ? pass("rollback-source-release", "Locked source release exists in this business", sourceReleaseId, sourceRelease.id) : fail("rollback-source-release", "Locked source release exists in this business", sourceReleaseId, null));
    checks.push(target ? pass("rollback-target-exists", "Locked restore target exists in this business", targetReleaseId, target.id) : fail("rollback-target-exists", "Locked restore target exists in this business", targetReleaseId, null));
    checks.push(sourceRelease && target && sourceRelease.managedSiteId === target.managedSiteId ? pass("rollback-release-site", "Source and restore target belong to the same managed site", sourceRelease.managedSiteId, target.managedSiteId) : fail("rollback-release-site", "Source and restore target belong to the same managed site", sourceRelease?.managedSiteId ?? null, target?.managedSiteId ?? null));
    checks.push(target && (!targetWebsiteRevisionId || target.websiteRevisionId === targetWebsiteRevisionId) ? pass("rollback-target-revision", "Restore target matches the revision locked by the rollback action", targetWebsiteRevisionId || target.websiteRevisionId, target.websiteRevisionId) : fail("rollback-target-revision", "Restore target matches the revision locked by the rollback action", targetWebsiteRevisionId, target?.websiteRevisionId ?? null));
    checks.push(site && active && site.activeReleaseId === active.id ? pass("rollback-route", "Managed site points to the independently observed rollback-created release", active.id, site.activeReleaseId) : fail("rollback-route", "Managed site points to the independently observed rollback-created release", active?.id ?? "active release", site?.activeReleaseId ?? null));
    checks.push(target && active && active.websiteRevisionId === target.websiteRevisionId ? pass("rollback-artifact", "Active release uses the exact target release artifact", target.websiteRevisionId, active.websiteRevisionId) : fail("rollback-artifact", "Active release uses the exact target release artifact", target?.websiteRevisionId ?? null, active?.websiteRevisionId ?? null));
    checks.push(active?.status === "active" ? pass("rollback-active", "Rollback-created release is active", "active", active.status) : fail("rollback-active", "Rollback-created release is active", "active", active?.status ?? null));
    checks.push(active?.rollbackOfReleaseId === sourceReleaseId ? pass("rollback-lineage", "Active release records the exact locked source-release lineage", sourceReleaseId, active.rollbackOfReleaseId) : fail("rollback-lineage", "Active release records the exact locked source-release lineage", sourceReleaseId, active?.rollbackOfReleaseId ?? null));
    checks.push(rollbackReleaseId && active?.id === rollbackReleaseId ? pass("rollback-execution-reference", "Fresh active release matches the durable execution reference", rollbackReleaseId, active.id) : fail("rollback-execution-reference", "Fresh active release matches the durable execution reference", rollbackReleaseId || "rollbackReleaseId", active?.id ?? null));
    checks.push(revision?.status === "deployed" ? pass("rollback-revision-deployed", "Restored immutable revision is deployed", "deployed", revision.status) : fail("rollback-revision-deployed", "Restored immutable revision is deployed", "deployed", revision?.status ?? null));
  } else {
    checks.push(unknown("managed-operation", "Managed-site operation has a verifier", input.workflow.actionType, null, "No deterministic managed-site verifier exists for this action type."));
  }

  return {
    verifierType: "managed-site-state",
    observation,
    checks,
    provenance: "first-party-measured",
    provider: "growth-os-managed-site-state",
    observedAt,
    note: "Fresh server-side read of Growth OS managed-site state, independent from the workflow execution return value.",
  };
}

async function observeWordPress(input: VerificationObserverInput): Promise<VerificationObservationResult> {
  const implementation = input.action.implementation || {};
  const implementationKind = text(implementation.kind);
  if (["wordpress-content-mutation", "wordpress-content-rollback"].includes(implementationKind)) {
    const resourceType: WordPressResourceType = text(implementation.resourceType) === "post" ? "post" : "page";
    const resourceId = text(implementation.resourceId || input.workflow.result.externalId || input.workflow.result.resourceId);
    const observedAt = new Date().toISOString();
    if (!resourceId) {
      return { verifierType: "wordpress-post", observation: { resourceType, resourceId, found: false }, checks: [unknown("wordpress-reference", "WordPress verification has an exact resource ID", "concrete resource ID", resourceId)], provenance: "first-party-measured", provider: "wordpress-rest-api", observedAt, note: "WordPress verification could not start without the exact resource identity returned/locked by the execution contract." };
    }
    const credential = await resolveWordPressCredential(input.workspaceId, input.businessId);
    const planFields = input.action.verificationPlan.expectedFields;
    const expected = planFields && typeof planFields === "object" && !Array.isArray(planFields)
      ? planFields as WordPressMutationPayload
      : implementation.payload && typeof implementation.payload === "object" && !Array.isArray(implementation.payload)
        ? implementation.payload as WordPressMutationPayload
        : {};
    const selectors = { metaKeys: Object.keys(expected.meta || {}), restFieldNames: Object.keys(expected.restFields || {}) };
    const resource = await getWordPressResource(credential, resourceType, resourceId, selectors);
    const checks: VerificationCheck[] = [
      checkEqual("wordpress-id", `Fetched the exact WordPress ${resourceType}`, resourceId, resource.id),
    ];
    const fieldChecks: Array<[keyof WordPressMutationPayload, string, unknown]> = [
      ["title", "title", resource.title],
      ["content", "content", resource.content],
      ["excerpt", "excerpt", resource.excerpt],
      ["slug", "slug", resource.slug],
      ["status", "status", resource.status],
      ["parent", "parent", resource.parent],
      ["featuredMedia", "featured media", resource.featuredMedia],
    ];
    for (const [key, label, observed] of fieldChecks) {
      if (expected[key] !== undefined) checks.push(checkEqual(`wordpress-${String(key)}`, `Persisted WordPress ${label} matches the approved contract`, expected[key], observed));
    }
    for (const [key, value] of Object.entries(expected.meta || {})) checks.push(checkStructured(`wordpress-meta-${key}`, `Persisted WordPress meta.${key} matches the approved contract`, value, resource.meta[key]));
    for (const [key, value] of Object.entries(expected.restFields || {})) checks.push(checkStructured(`wordpress-rest-${key}`, `Persisted WordPress REST field ${key} matches the approved contract`, value, resource.restFields[key]));

    const expectedMedia = input.action.verificationPlan.expectedMediaBinding && typeof input.action.verificationPlan.expectedMediaBinding === "object" && !Array.isArray(input.action.verificationPlan.expectedMediaBinding)
      ? input.action.verificationPlan.expectedMediaBinding as WordPressMediaBinding
      : implementation.mediaBinding && typeof implementation.mediaBinding === "object" && !Array.isArray(implementation.mediaBinding)
        ? implementation.mediaBinding as WordPressMediaBinding
        : null;
    let observedMedia: Awaited<ReturnType<typeof getWordPressMedia>> | null = null;
    if (expectedMedia) {
      const mediaId = text(input.workflow.result.mediaId || resource.featuredMedia);
      if (!mediaId) checks.push(fail("wordpress-media-id", "Execution left an exact WordPress media ID for the approved media binding", "concrete media ID", mediaId));
      else {
        try {
          observedMedia = await getWordPressMedia(credential, mediaId);
          checks.push(checkEqual("wordpress-media-slug", "WordPress media uses the approved hash-derived slug", expectedMedia.deterministicSlug, observedMedia.slug));
          checks.push(checkEqual("wordpress-media-alt", "WordPress media alternative text matches the rights-approved asset contract", expectedMedia.altText, observedMedia.altText));
          if (observedMedia.mimeType) checks.push(checkEqual("wordpress-media-mime", "WordPress media MIME type matches the approved source asset", expectedMedia.contentType, observedMedia.mimeType));
          if (expectedMedia.bindAs === "featured-media") checks.push(checkEqual("wordpress-featured-media-binding", "The exact approved WordPress resource uses the uploaded media as featured media", mediaId, String(resource.featuredMedia)));
        } catch (error) {
          checks.push(fail("wordpress-media-observation", "Fresh authenticated WordPress media observation succeeds", expectedMedia.deterministicSlug, error instanceof Error ? error.message : "media observation failed"));
        }
      }
    }
    if (!Object.keys(expected).length) {
      checks.push(unknown("wordpress-expected-fields", "The verification contract contains exact WordPress fields", "one or more approved fields", expected));
    } else if (!wordPressSnapshotMatchesPayload(resource, expected)) {
      // Field-level checks above identify the exact mismatch; no execution response is accepted as substitute proof.
    }
    const semanticRule = text(input.action.verificationPlan.semanticRule);
    if (semanticRule) {
      if (resource.status !== "publish" || !resource.link) {
        checks.push(unknown("wordpress-semantic-rule", `Fresh public website rule ${semanticRule} passes after the WordPress write`, "pass on published public resource", resource.status, "The exact CMS write is persisted, but the requested semantic postcondition cannot be publicly verified until the resource is published."));
      } else {
        try {
          const audit = await collectSurgicalWebsiteEvidence(resource.link);
          const claims = audit ? websiteEvidenceClaims(audit.evidence as never) : [];
          const target = (() => { try { const u = new URL(resource.link); u.hash = ""; return u.toString().replace(/\/$/, ""); } catch { return resource.link.replace(/\/$/, ""); } })();
          const matching = claims.filter((claim) => {
            if (claim.field !== semanticRule) return false;
            const scoped = text((claim.scope as Record<string, unknown> | undefined)?.url || claim.sourceUrl);
            try { const u = new URL(scoped); u.hash = ""; return u.toString().replace(/\/$/, "") === target; } catch { return scoped.replace(/\/$/, "") === target; }
          });
          const passed = matching.some((claim) => (claim.value as { status?: unknown } | null)?.status === "pass");
          const failed = matching.some((claim) => (claim.value as { status?: unknown } | null)?.status === "fail");
          checks.push(passed ? pass("wordpress-semantic-rule", `Fresh public website rule ${semanticRule} passes after the WordPress write`, "pass", "pass") : failed ? fail("wordpress-semantic-rule", `Fresh public website rule ${semanticRule} passes after the WordPress write`, "pass", "fail") : unknown("wordpress-semantic-rule", `Fresh public website rule ${semanticRule} passes after the WordPress write`, "pass", matching.map((claim) => claim.value), "The bounded fresh crawl did not produce a conclusive target-page rule result."));
        } catch (error) {
          checks.push(fail("wordpress-semantic-rule", `Fresh public website rule ${semanticRule} passes after the WordPress write`, "pass", error instanceof Error ? error.message : "public semantic verification failed"));
        }
      }
    }
    const semanticMapping = input.action.verificationPlan.semanticMapping && typeof input.action.verificationPlan.semanticMapping === "object" && !Array.isArray(input.action.verificationPlan.semanticMapping)
      ? input.action.verificationPlan.semanticMapping as WordPressSemanticMapping
      : implementation.semanticMapping && typeof implementation.semanticMapping === "object" && !Array.isArray(implementation.semanticMapping)
        ? implementation.semanticMapping as WordPressSemanticMapping
        : null;
    if (semanticMapping) {
      if (resource.status !== "publish" || !resource.link) {
        checks.push(unknown("wordpress-rich-public", `Fresh public ${semanticMapping.purpose} postcondition is observed`, "published public resource", resource.status, "The exact CMS field is persisted, but public semantics cannot be proven until this resource is published."));
      } else if (semanticMapping.purpose === "internal-link") {
        try {
          const response = await fetch(resource.link, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "GrowthOS-Verification/9.47" } });
          const html = response.ok ? await response.text() : "";
          const observed = response.ok && exactPublicAnchorObserved(html, resource.link, text(semanticMapping.internalLinkHref), text(semanticMapping.internalLinkAnchor));
          checks.push(observed ? pass("wordpress-internal-link-public", "Fresh public page contains the exact approved internal-link href and anchor", { href: semanticMapping.internalLinkHref, anchor: semanticMapping.internalLinkAnchor }, "observed") : fail("wordpress-internal-link-public", "Fresh public page contains the exact approved internal-link href and anchor", { href: semanticMapping.internalLinkHref, anchor: semanticMapping.internalLinkAnchor }, response.ok ? "not observed" : `HTTP ${response.status}`));
        } catch (error) {
          checks.push(fail("wordpress-internal-link-public", "Fresh public page contains the exact approved internal-link href and anchor", { href: semanticMapping.internalLinkHref, anchor: semanticMapping.internalLinkAnchor }, error instanceof Error ? error.message : "public link verification failed"));
        }
      } else {
        try {
          const audit = await collectSurgicalWebsiteEvidence(resource.link);
          const claims = audit ? websiteEvidenceClaims(audit.evidence as never) : [];
          const target = normalizedUrl(resource.link);
          const scoped = claims.filter((claim) => normalizedUrl((claim.scope as Record<string, unknown> | undefined)?.url || claim.sourceUrl) === target);
          if (semanticMapping.purpose === "meta-description") {
            const rule = scoped.find((claim) => claim.field === "website.check.meta-description-present");
            const actual = scoped.find((claim) => claim.field === "website.page.metaDescription")?.value;
            const passed = (rule?.value as { status?: unknown } | undefined)?.status === "pass";
            checks.push(passed ? pass("wordpress-meta-description-public", "Fresh public page renders a meta description", "present", actual) : fail("wordpress-meta-description-public", "Fresh public page renders a meta description", "present", actual || null));
            if (semanticMapping.publicExpectedValue) checks.push(checkEqual("wordpress-meta-description-value", "Fresh public meta description matches the explicitly locked public value", semanticMapping.publicExpectedValue, actual));
          } else if (semanticMapping.purpose === "canonical") {
            const rule = scoped.find((claim) => claim.field === "website.check.canonical-present");
            const actual = scoped.find((claim) => claim.field === "website.page.canonical")?.value;
            const passed = (rule?.value as { status?: unknown } | undefined)?.status === "pass";
            checks.push(passed ? pass("wordpress-canonical-public", "Fresh public page renders a canonical URL", "present", actual) : fail("wordpress-canonical-public", "Fresh public page renders a canonical URL", "present", actual || null));
            if (semanticMapping.publicExpectedValue) checks.push(normalizedUrl(actual, resource.link) === normalizedUrl(semanticMapping.publicExpectedValue, resource.link) ? pass("wordpress-canonical-value", "Fresh public canonical matches the explicitly locked public URL", semanticMapping.publicExpectedValue, actual) : fail("wordpress-canonical-value", "Fresh public canonical matches the explicitly locked public URL", semanticMapping.publicExpectedValue, actual));
          } else if (semanticMapping.purpose === "schema") {
            const actual = scoped.find((claim) => claim.field === "website.page.schemaTypes")?.value;
            const types = Array.isArray(actual) ? actual.map((item) => text(item).toLowerCase()) : [];
            const expectedType = text(semanticMapping.schemaType).toLowerCase();
            checks.push(expectedType && types.includes(expectedType) ? pass("wordpress-schema-public", "Fresh public JSON-LD exposes the exact approved schema @type", semanticMapping.schemaType, actual) : fail("wordpress-schema-public", "Fresh public JSON-LD exposes the exact approved schema @type", semanticMapping.schemaType, actual || []));
          }
        } catch (error) {
          checks.push(fail("wordpress-rich-public", `Fresh public ${semanticMapping.purpose} postcondition is observed`, semanticMapping, error instanceof Error ? error.message : "public semantic verification failed"));
        }
      }
    }

    if (Boolean(input.action.verificationPlan.publicCheck) || expected.status === "publish") {
      if (!resource.link) checks.push(fail("wordpress-public-url", "Published WordPress resource has a public URL", "public URL", resource.link));
      else {
        try {
          const response = await fetch(resource.link, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "GrowthOS-Verification/9.47" } });
          checks.push(response.ok ? pass("wordpress-public-http", "Published WordPress resource returns a successful public HTTP response", "HTTP 2xx", response.status) : fail("wordpress-public-http", "Published WordPress resource returns a successful public HTTP response", "HTTP 2xx", response.status));
        } catch (error) {
          checks.push(fail("wordpress-public-http", "Published WordPress resource returns a successful public HTTP response", "HTTP 2xx", error instanceof Error ? error.message : "public fetch failed"));
        }
      }
    }
    return { verifierType: "wordpress-post", observation: { ...(resource as unknown as Record<string, unknown>), ...(observedMedia ? { media: observedMedia } : {}) }, checks, sourceUrl: resource.link, provenance: "first-party-measured", provider: "wordpress-rest-api", observedAt: resource.modifiedAt || observedAt, note: "Fresh authenticated WordPress REST reads compare exact approved core/meta/custom fields and any hash-bound media attachment. Published rich actions also receive an independent public semantic observation. Execution return values are not used as verification proof." };
  }

  const jobId = text(input.workflow.input.deliveryJobId || input.workflow.result.deliveryJobId);
  const job = jobId ? await getDb().query.deliveryJobs.findFirst({ where: and(eq(deliveryJobs.id, jobId), eq(deliveryJobs.businessId, input.businessId)) }) : null;
  const request = job?.requestJson ? JSON.parse(job.requestJson) as Record<string, unknown> : {};
  const postId = text(job?.externalId || input.workflow.result.externalId);
  if (!job || !postId) {
    const observedAt = new Date().toISOString();
    return { verifierType: "wordpress-post", observation: { jobId, postId, found: false }, checks: [unknown("wordpress-reference", "WordPress verification has an exact delivery job and external post ID", "delivery job + post ID", { job: Boolean(job), postId }, "The executor did not leave enough durable external identity to perform an independent GET.")], provenance: "first-party-measured", provider: "wordpress-rest-api", observedAt, note: "WordPress verification could not start without an exact external post ID." };
  }
  const post = await getWordPressPost(postId);
  const checks: VerificationCheck[] = [
    checkEqual("wordpress-id", "Fetched the exact WordPress post", postId, post.id),
    checkEqual("wordpress-status", "WordPress object remains a private draft", "draft", post.status),
    checkEqual("wordpress-title", "Persisted WordPress title matches the approved request", request.title, post.title),
    checkEqual("wordpress-content", "Persisted WordPress content matches the approved request", request.content, post.content),
  ];
  if (text(request.excerpt)) checks.push(checkEqual("wordpress-excerpt", "Persisted WordPress excerpt matches the approved request", request.excerpt, post.excerpt));
  else checks.push(optional("wordpress-excerpt", "No excerpt comparison required", "", post.excerpt));
  return { verifierType: "wordpress-post", observation: post, checks, sourceUrl: post.link, provenance: "first-party-measured", provider: "wordpress-rest-api", observedAt: post.observedAt, note: "Fresh authenticated GET /wp/v2/posts/<id>?context=edit; the create response is not used as proof." };
}

async function observeGbpPost(input: VerificationObserverInput): Promise<VerificationObservationResult> {
  const jobId = text(input.workflow.input.deliveryJobId || input.workflow.result.deliveryJobId);
  const job = jobId ? await getDb().query.deliveryJobs.findFirst({ where: and(eq(deliveryJobs.id, jobId), eq(deliveryJobs.businessId, input.businessId)) }) : null;
  const request = job?.requestJson ? JSON.parse(job.requestJson) as Record<string, unknown> : {};
  const payload = request.payload && typeof request.payload === "object" && !Array.isArray(request.payload) ? request.payload as Record<string, unknown> : {};
  const postName = text(job?.externalId || input.workflow.result.externalId);
  if (!job || !postName) {
    const observedAt = new Date().toISOString();
    return { verifierType: "gbp-local-post", observation: { jobId, postName, found: false }, checks: [unknown("gbp-post-reference", "GBP verification has an exact delivery job and local-post resource name", "delivery job + resource name", { job: Boolean(job), postName })], provenance: "google-first-party", provider: "google-business-profile", observedAt, note: "GBP post verification could not start without an exact local-post resource name." };
  }
  const { credential } = await resolveGoogleBusinessProfileCredential(input.workspaceId, input.businessId);
  const post = await getGoogleBusinessProfilePost(postName, credential);
  const checks: VerificationCheck[] = [
    checkEqual("gbp-post-name", "Fetched the exact GBP local post resource", postName, post.name),
    checkEqual("gbp-post-summary", "Persisted GBP summary matches the approved payload", payload.summary, post.summary),
  ];
  if (text(payload.topicType)) checks.push(checkEqual("gbp-post-topic", "Persisted GBP topic type matches the approved payload", payload.topicType, post.topicType));
  if (text(payload.languageCode)) checks.push(checkEqual("gbp-post-language", "Persisted GBP language matches the approved payload", payload.languageCode, post.languageCode));
  const expectedCta = payload.callToAction && typeof payload.callToAction === "object" && !Array.isArray(payload.callToAction) ? payload.callToAction as Record<string, unknown> : null;
  if (expectedCta) {
    checks.push(checkEqual("gbp-post-cta-type", "Persisted GBP call-to-action type matches the approved payload", expectedCta.actionType, post.callToAction?.actionType));
    if (text(expectedCta.url)) checks.push(checkEqual("gbp-post-cta-url", "Persisted GBP call-to-action URL matches the approved payload", expectedCta.url, post.callToAction?.url));
  }
  return { verifierType: "gbp-local-post", observation: post, checks, sourceUrl: post.searchUrl, provenance: "google-first-party", provider: "google-business-profile", observedAt: post.observedAt, note: "Fresh authenticated GET of the exact Google Business Profile local-post resource; the publish response is not used as proof." };
}

async function observeGbpReview(input: VerificationObserverInput): Promise<VerificationObservationResult> {
  const profileReviewId = text(input.workflow.input.profileReviewId || input.workflow.result.profileReviewId);
  const review = profileReviewId ? await getDb().query.businessProfileReviews.findFirst({ where: and(eq(businessProfileReviews.id, profileReviewId), eq(businessProfileReviews.businessId, input.businessId)) }) : null;
  if (!review?.providerReviewName) {
    const observedAt = new Date().toISOString();
    return { verifierType: "gbp-review", observation: { profileReviewId, found: false }, checks: [unknown("gbp-review-reference", "GBP verification has the exact source review resource", "review resource name", null)], provenance: "google-first-party", provider: "google-business-profile", observedAt, note: "GBP review verification could not start without the exact provider review name." };
  }
  const { credential } = await resolveGoogleBusinessProfileCredential(input.workspaceId, input.businessId);
  const observed = await getGoogleBusinessProfileReview(review.providerReviewName, credential);
  const checks: VerificationCheck[] = [
    checkEqual("gbp-review-name", "Fetched the exact GBP review resource", review.providerReviewName, observed.name),
    checkEqual("gbp-reply-comment", "Persisted GBP review reply matches the exact approved reply", review.draftComment, observed.replyComment),
    observed.replyUpdateTime ? pass("gbp-reply-update-time", "Google reports a persisted reply update time", "non-empty updateTime", observed.replyUpdateTime) : fail("gbp-reply-update-time", "Google reports a persisted reply update time", "non-empty updateTime", observed.replyUpdateTime),
  ];
  return { verifierType: "gbp-review", observation: observed, checks, provenance: "google-first-party", provider: "google-business-profile", observedAt: observed.observedAt, note: "Fresh authenticated GET of the exact Google Business Profile review and its persisted reviewReply." };
}

async function observePublicWebsite(input: VerificationObserverInput): Promise<VerificationObservationResult> {
  const target = text(input.action.target) || input.businessWebsite;
  const observedAt = new Date().toISOString();
  if (!target || !/^https?:\/\//i.test(target)) {
    return { verifierType: "public-website", observation: { target }, checks: [unknown("public-url", "A concrete public URL is available for verification", "public http(s) URL", target)], provenance: "direct-observation", provider: "growth-os-website-observer", observedAt, note: "No public URL was available for a fresh website observation." };
  }
  let audit;
  try {
    audit = await collectSurgicalWebsiteEvidence(target);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Website observation failed.";
    return { verifierType: "public-website", observation: { target, error: message }, checks: [fail("website-observation", "Fresh website observation succeeds", "observable public HTML", message)], sourceUrl: target, provenance: "direct-observation", provider: "growth-os-website-observer", observedAt, note: "Fresh public website observation failed." };
  }
  if (!audit) return { verifierType: "public-website", observation: { target, found: false }, checks: [unknown("website-observation", "Fresh website observation returns evidence", "website evidence", null)], sourceUrl: target, provenance: "direct-observation", provider: "growth-os-website-observer", observedAt, note: "Website observer returned no evidence." };
  const claims = websiteEvidenceClaims(audit.evidence as never);
  const method = text(input.action.verificationPlan.method).toLowerCase();
  const rule = text(input.action.verificationPlan.rule);
  const checks: VerificationCheck[] = [];
  if (method === "rerun-surgical-website-evidence" && rule) {
    const matching = claims.filter((claim) => claim.field === rule);
    const passed = matching.some((claim) => (claim.value as { status?: unknown } | null)?.status === "pass");
    const failed = matching.some((claim) => (claim.value as { status?: unknown } | null)?.status === "fail");
    checks.push(passed ? pass("website-rule", `Fresh website rule ${rule} passes`, "pass", "pass") : failed ? fail("website-rule", `Fresh website rule ${rule} passes`, "pass", "fail") : unknown("website-rule", `Fresh website rule ${rule} passes`, "pass", matching.map((item) => item.value), "The bounded fresh crawl did not produce a conclusive scoped rule result."));
  } else if (method === "publish-and-run-surgical-website-evidence") {
    for (const ruleField of ["website.check.http-success", "website.check.canonical-present", "website.check.indexable"]) {
      const matching = claims.filter((claim) => claim.field === ruleField);
      const passed = matching.some((claim) => (claim.value as { status?: unknown } | null)?.status === "pass");
      checks.push(passed ? pass(ruleField, `${ruleField} passes on fresh public observation`, "pass", "pass") : matching.some((claim) => (claim.value as { status?: unknown } | null)?.status === "fail") ? fail(ruleField, `${ruleField} passes on fresh public observation`, "pass", "fail") : unknown(ruleField, `${ruleField} passes on fresh public observation`, "pass", null));
    }
    checks.push(unknown("domain-ownership", "Owned-domain control is independently confirmed", "verified ownership/control", null, "A public crawl cannot prove legal/administrative control of the domain. Keep the overall receipt inconclusive until an ownership-specific verifier exists."));
  } else {
    checks.push(unknown("website-plan", "Website verification plan is supported", "supported deterministic website plan", method || null));
  }
  return { verifierType: "public-website", observation: { target, finalUrl: audit.evidence.finalUrl, pagesObserved: audit.evidence.preflight.checkedPageCount, generatedAt: audit.evidence.generatedAt }, checks, sourceUrl: audit.evidence.finalUrl || target, provenance: "direct-observation", provider: "growth-os-website-observer", observedAt: audit.evidence.generatedAt || observedAt, note: "Fresh bounded public website observation. Bounded crawl coverage is not a claim that the entire site was verified." };
}

export async function observeVerificationPostcondition(input: VerificationObserverInput): Promise<VerificationObservationResult> {
  if (input.verifierType === "managed-site-state") return observeManagedSite(input);
  if (input.verifierType === "wordpress-post") return observeWordPress(input);
  if (input.verifierType === "gbp-local-post") return observeGbpPost(input);
  if (input.verifierType === "gbp-review") return observeGbpReview(input);
  if (input.verifierType === "public-website") return observePublicWebsite(input);
  const observedAt = new Date().toISOString();
  return {
    verifierType: input.verifierType,
    observation: { executionResult: input.workflow.result },
    checks: [unknown("independent-verifier", "An independent deterministic postcondition verifier exists", "independent verifier", null, "Execution success and operator notes are not accepted as verification evidence. This action needs a connector-specific or public-observation verifier.")],
    provenance: "calculated",
    provider: "growth-os-verification-engine",
    observedAt,
    note: "No independent verifier is implemented for this exact action. The receipt must remain inconclusive.",
  };
}
