import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  businessLifecycleProfiles,
  businesses,
  executionWorkflows,
  growthActions,
  providerConnections,
  siteStudioAssets,
  strategyCompilerRuns,
  workspaces,
} from "@/db/schema";
import {
  discoverWordPressCapabilities,
  fingerprintWordPressSnapshot,
  getWordPressObservedEditableKeys,
  getWordPressResource,
  listWordPressResources,
  normalizeWordPressMutationPayload,
  normalizeWordPressRoot,
  prepareWordPressMediaBinding,
  resolveWordPressCredential,
  type LockedWordPressMutation,
  type WordPressCapabilitySnapshot,
  type WordPressMutationPayload,
  type WordPressResourceType,
  type WordPressSemanticMapping,
  wordPressCoreActionSupport,
  WORDPRESS_MANAGED_BOUNDARY,
} from "./wordpress-managed";
import { richSemanticPurposesForAction, validateSemanticMapping } from "./wordpress-rich-contract";
import { loadProgramGrowthActionState } from "./program-growth-action-state";

export const WORDPRESS_ACTION_PREPARATION_VERSION = "9.47" as const;
const now = () => new Date().toISOString();

async function context(ownerEmail: string, businessId: string) {
  const workspace = await getDb().query.workspaces.findFirst({ where: eq(workspaces.ownerEmail, ownerEmail) });
  if (!workspace) throw new Error("Workspace not found.");
  const [business, lifecycle] = await Promise.all([
    getDb().query.businesses.findFirst({ where: and(eq(businesses.id, businessId), eq(businesses.workspaceId, workspace.id)) }),
    getDb().query.businessLifecycleProfiles.findFirst({ where: eq(businessLifecycleProfiles.businessId, businessId) }),
  ]);
  if (!business) throw new Error("Business not found in this workspace.");
  if (lifecycle?.mode !== "managed-client") throw new Error("Governed WordPress execution is available only after this business is explicitly converted to a managed client.");
  return { workspace, business };
}


function sameWebsiteHost(website: string, siteRoot: string) {
  if (!website.trim()) return true;
  try {
    const a = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    const b = new URL(siteRoot);
    const clean = (host: string) => host.toLowerCase().replace(/^www\./, "");
    return clean(a.hostname) === clean(b.hostname);
  } catch { return false; }
}

async function currentWordPressPreparationActionId(workspaceId: string, businessId: string) {
  const programState = await loadProgramGrowthActionState({ workspaceId, businessId });
  if (programState.bundle) {
    const actionId = programState.bridge?.current?.actionId || "";
    if (!actionId || (programState.state !== "ready-to-compile" && programState.state !== "compiled")) {
      throw new Error(programState.blocker || "No current Program-scoped GrowthAction is eligible for WordPress preparation.");
    }
    return actionId;
  }
  const compiler = await getDb().query.strategyCompilerRuns.findFirst({ where: eq(strategyCompilerRuns.businessId, businessId), orderBy: [desc(strategyCompilerRuns.updatedAt)] });
  if (!compiler?.nextBestActionId) throw new Error("Compile a current Next Best Action before preparing WordPress execution.");
  return compiler.nextBestActionId;
}

export async function wordPressManagedState(ownerEmail: string, businessId: string) {
  const { workspace, business } = await context(ownerEmail, businessId);
  const [row, assets] = await Promise.all([
    getDb().query.providerConnections.findFirst({ where: and(eq(providerConnections.workspaceId, workspace.id), eq(providerConnections.businessId, businessId), eq(providerConnections.providerId, "wordpress")) }),
    getDb().query.siteStudioAssets.findMany({ where: and(eq(siteStudioAssets.businessId, businessId), eq(siteStudioAssets.status, "ready")), orderBy: [desc(siteStudioAssets.createdAt)] }),
  ]);
  let selectedActionId = "";
  try { selectedActionId = await currentWordPressPreparationActionId(workspace.id, businessId); } catch { selectedActionId = ""; }
  const action = selectedActionId ? await getDb().query.growthActions.findFirst({ where: and(eq(growthActions.id, selectedActionId), eq(growthActions.businessId, businessId)) }) : null;
  let implementation: Record<string, unknown> = {};
  try { implementation = action ? JSON.parse(action.implementationJson || "{}") as Record<string, unknown> : {}; } catch { implementation = {}; }
  return {
    version: WORDPRESS_ACTION_PREPARATION_VERSION,
    business: { id: business.id, name: business.name, website: business.website },
    connection: row ? { status: row.status, siteRoot: row.externalLocationName, username: row.externalAccountId, label: row.externalLocationLabel, lastError: row.lastError, updatedAt: row.updatedAt } : null,
    currentAction: action ? { id: action.id, actionType: action.actionType, objective: action.objective, target: action.target, status: action.status, executionConnector: action.executionConnector, prepared: implementation.kind === "wordpress-content-mutation" || implementation.kind === "wordpress-content-rollback", implementation, richPurposes: richSemanticPurposesForAction(action.actionType) } : null,
    rightsConfirmedImages: assets.filter((asset) => asset.contentType.startsWith("image/") && asset.rightsConfirmedBy && asset.rightsConfirmedAt).slice(0, 40).map((asset) => ({ id: asset.id, fileName: asset.fileName, contentType: asset.contentType, sizeBytes: asset.sizeBytes, altText: asset.altText, slot: asset.slot, rightsConfirmedAt: asset.rightsConfirmedAt })),
    boundary: WORDPRESS_MANAGED_BOUNDARY,
  };
}

export async function listManagedWordPressResources(ownerEmail: string, businessId: string, type: WordPressResourceType, search = "") {
  const { workspace } = await context(ownerEmail, businessId);
  const credential = await resolveWordPressCredential(workspace.id, businessId);
  return listWordPressResources(credential, type, search);
}

export async function loadManagedWordPressResource(ownerEmail: string, businessId: string, type: WordPressResourceType, resourceId: string) {
  const { workspace, business } = await context(ownerEmail, businessId);
  const credential = await resolveWordPressCredential(workspace.id, businessId);
  if (!sameWebsiteHost(business.website || "", credential.siteRoot)) throw new Error("The connected WordPress site does not match this managed business website hostname.");
  const [capabilities, observed] = await Promise.all([
    discoverWordPressCapabilities(credential),
    getWordPressObservedEditableKeys(credential, type, resourceId),
  ]);
  const cap = type === "post" ? capabilities.post : capabilities.page;
  const metaKeys = Array.from(new Set([...cap.registeredMetaKeys, ...cap.observedMetaKeys, ...observed.metaKeys])).sort();
  const restFieldNames = cap.customWritableFields.map((field) => field.name).sort();
  const resource = await getWordPressResource(credential, type, resourceId, { metaKeys, restFieldNames });
  return { ...resource, editableMetaKeys: metaKeys, editableRestFields: cap.customWritableFields };
}

export async function discoverManagedWordPressCapabilitiesForOwner(ownerEmail: string, businessId: string) {
  const { workspace, business } = await context(ownerEmail, businessId);
  const credential = await resolveWordPressCredential(workspace.id, businessId);
  if (!sameWebsiteHost(business.website || "", credential.siteRoot)) throw new Error("The connected WordPress site does not match this managed business website hostname.");
  return discoverWordPressCapabilities(credential);
}

function mappedPayloadValue(payload: WordPressMutationPayload, fieldPath = "") {
  if (fieldPath.startsWith("meta.")) {
    const key = fieldPath.slice(5);
    return Object.prototype.hasOwnProperty.call(payload.meta || {}, key) ? (payload.meta || {})[key] : undefined;
  }
  if (fieldPath.startsWith("rest.")) {
    const key = fieldPath.slice(5);
    return Object.prototype.hasOwnProperty.call(payload.restFields || {}, key) ? (payload.restFields || {})[key] : undefined;
  }
  return undefined;
}

export async function prepareCurrentGrowthActionForWordPress(ownerEmail: string, actor: string, businessId: string, input: {
  mode: "create" | "update";
  resourceType: WordPressResourceType;
  resourceId?: string;
  payload: WordPressMutationPayload;
  mediaAssetId?: string;
  semanticMapping?: WordPressSemanticMapping;
}) {
  const { workspace, business } = await context(ownerEmail, businessId);
  const selectedActionId = await currentWordPressPreparationActionId(workspace.id, businessId);
  const action = await getDb().query.growthActions.findFirst({ where: and(eq(growthActions.id, selectedActionId), eq(growthActions.businessId, businessId)) });
  if (!action) throw new Error("The current Next Best Action no longer exists.");
  const coreSupport = wordPressCoreActionSupport(action.actionType);
  const richPurposes = richSemanticPurposesForAction(action.actionType);
  if (!coreSupport.supported && !richPurposes.length) throw new Error(`The current Growth Action has no governed WordPress implementation path: ${coreSupport.reason}`);
  const existingWorkflow = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.actionId, action.id), orderBy: [desc(executionWorkflows.updatedAt)] });
  if (existingWorkflow) throw new Error("This Growth Action already has a durable workflow snapshot and is immutable. Compile a fresh action before changing its WordPress execution contract.");

  const credential = await resolveWordPressCredential(workspace.id, businessId);
  if (!sameWebsiteHost(business.website || "", credential.siteRoot)) throw new Error("The connected WordPress site does not match the managed business website hostname. Reconnect the correct site before approval.");
  const timestamp = now();
  const capabilities = await discoverWordPressCapabilities(credential);
  const resourceId = String(input.resourceId || "");
  if (input.mode === "update") {
    if (!/^\d+$/.test(resourceId)) throw new Error("Choose the exact existing WordPress page/post before preparing an update.");
    const observed = await getWordPressObservedEditableKeys(credential, input.resourceType, resourceId);
    const cap = input.resourceType === "post" ? capabilities.post : capabilities.page;
    cap.observedMetaKeys = Array.from(new Set([...cap.observedMetaKeys, ...observed.metaKeys])).sort();
  }

  const mediaBinding = input.mediaAssetId ? await prepareWordPressMediaBinding(workspace.id, businessId, input.mediaAssetId, timestamp) : undefined;
  if (mediaBinding && !capabilities.media.uploadSupported) {
    throw new Error("This authenticated WordPress user/site does not prove the wp/v2 media-upload capability. Remove the media binding or grant the user a revocable account with upload_files permission.");
  }
  const payload = normalizeWordPressMutationPayload(input.payload, { allowEmpty: Boolean(mediaBinding) });
  const semanticMapping = input.semanticMapping ? { ...input.semanticMapping } : undefined;
  if (semanticMapping) {
    const mapped = semanticMapping.fieldPath ? mappedPayloadValue(payload, semanticMapping.fieldPath) : undefined;
    validateSemanticMapping({
      actionType: action.actionType,
      resourceType: input.resourceType,
      mapping: semanticMapping,
      capabilities,
      hasMappedPayloadValue: semanticMapping.purpose === "internal-link" ? true : mapped !== undefined,
    });
  } else if (!coreSupport.supported) {
    throw new Error(`This action needs an exact capability-proven REST/meta mapping before WordPress may execute it. ${coreSupport.reason}`);
  }
  if (!Object.keys(payload).length && !mediaBinding) throw new Error("Lock at least one exact WordPress field or one rights-confirmed media binding.");

  const selectors = { metaKeys: Object.keys(payload.meta || {}), restFieldNames: Object.keys(payload.restFields || {}) };
  let before: Awaited<ReturnType<typeof getWordPressResource>> | null = null;
  let beforeFingerprint = "";
  if (input.mode === "update") {
    before = await getWordPressResource(credential, input.resourceType, resourceId, selectors);
    beforeFingerprint = await fingerprintWordPressSnapshot(before);
  }

  const implementation: LockedWordPressMutation = {
    schemaVersion: 1,
    kind: "wordpress-content-mutation",
    mode: input.mode,
    canonicalActionType: action.actionType,
    resourceType: input.resourceType,
    ...(input.mode === "update" ? { resourceId, beforeFingerprint } : {}),
    siteRoot: normalizeWordPressRoot(credential.siteRoot),
    payload,
    ...(mediaBinding ? { mediaBinding } : {}),
    ...(semanticMapping ? { semanticMapping } : {}),
    preparedAt: timestamp,
  };
  const rollback = input.mode === "update" && before ? {
    actionType: "website.wordpress.rollback",
    connectorId: "wordpress",
    resourceType: input.resourceType,
    resourceId: before.id,
    restoreSnapshot: {
      title: before.title,
      content: before.content,
      excerpt: before.excerpt,
      slug: before.slug,
      status: ["draft", "pending", "private", "publish"].includes(before.status) ? before.status : "draft",
      parent: before.parent,
      featuredMedia: before.featuredMedia,
      ...(Object.keys(before.meta || {}).length ? { meta: before.meta } : {}),
      ...(Object.keys(before.restFields || {}).length ? { restFields: before.restFields } : {}),
    },
    beforeFingerprint,
    boundary: "Rollback is a separate protected action. It restores this exact pre-execution snapshot only if the live resource still matches the source execution result. Uploaded media is retained in the media library rather than destructively deleted by rollback.",
  } : {};
  const verificationPlan = {
    method: "wordpress-rest-exact",
    resourceType: input.resourceType,
    resourceId: input.mode === "update" ? resourceId : "from-execution-result",
    expectedFields: payload,
    publicCheck: payload.status === "publish" || Boolean(semanticMapping),
    success: "A fresh authenticated WordPress GET matches every exact approved core/REST/meta field. Any bound media must resolve to the exact hash-derived media slug and alt text. Public semantic expectations are independently re-observed on published content.",
    ...(coreSupport.semanticRule ? { semanticRule: coreSupport.semanticRule } : {}),
    ...(semanticMapping ? { semanticMapping } : {}),
    ...(mediaBinding ? { expectedMediaBinding: mediaBinding } : {}),
    causality: "This verifies implementation state only; search/business outcome measurement remains separate.",
  };
  await getDb().update(growthActions).set({
    executionConnector: "wordpress",
    implementationJson: JSON.stringify(implementation),
    reversible: input.mode === "update",
    rollbackJson: JSON.stringify(rollback),
    verificationPlanJson: JSON.stringify(verificationPlan),
    updatedAt: timestamp,
  }).where(eq(growthActions.id, action.id));
  const refreshed = await getDb().query.growthActions.findFirst({ where: eq(growthActions.id, action.id) });
  return {
    action: refreshed,
    before,
    capabilities,
    requiresConnectorRefresh: true,
    requiresPolicyReevaluation: true,
    requiresFreshApproval: true,
    note: "The current GrowthAction contract changed. Any earlier Program compilation receipt, connector match, policy authorization or approval is stale by design and must be recalculated against this exact WordPress payload/capability/media contract.",
  };
}
