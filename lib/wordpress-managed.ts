import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { businessLifecycleProfiles, businesses, providerConnections, siteStudioAssets, workspaces } from "@/db/schema";
import { decryptCredential, encryptCredential } from "./credential-vault";
import { runtimeValue } from "./runtime";

import {
  deriveWordPressCapabilitySnapshot,
  validateSemanticMapping,
  wordPressMediaSlug,
  WORDPRESS_RICH_BOUNDARY,
  WORDPRESS_RICH_EXECUTION_VERSION,
  type WordPressCapabilitySnapshot,
  type WordPressMediaBinding,
} from "./wordpress-rich-contract";

import {
  fingerprintWordPressSnapshot,
  normalizeWordPressMutationPayload,
  normalizeWordPressRoot,
  wordPressCoreActionSupport,
  wordPressSnapshotMatchesPayload,
  WORDPRESS_MANAGED_BOUNDARY,
  WORDPRESS_PROVIDER_ID,
  type LockedWordPressMutation,
  type WordPressMutationPayload,
  type WordPressResourceSnapshot,
  type WordPressResourceType,
} from "./wordpress-execution-contract";

export {
  fingerprintWordPressSnapshot,
  normalizeWordPressMutationPayload,
  normalizeWordPressRoot,
  wordPressCoreActionSupport,
  wordPressSnapshotMatchesPayload,
  WORDPRESS_MANAGED_BOUNDARY,
  WORDPRESS_MANAGED_EXECUTION_VERSION,
  WORDPRESS_PROVIDER_ID,
} from "./wordpress-execution-contract";
export type { LockedWordPressMutation, WordPressMutationPayload, WordPressPublishStatus, WordPressResourceSnapshot, WordPressResourceType } from "./wordpress-execution-contract";
export { WORDPRESS_RICH_BOUNDARY, WORDPRESS_RICH_EXECUTION_VERSION } from "./wordpress-rich-contract";
export type { WordPressCapabilitySnapshot, WordPressMediaBinding, WordPressSemanticMapping } from "./wordpress-rich-contract";

export type WordPressCredential = {
  siteRoot: string;
  username: string;
  applicationPassword: string;
  source: "business-connection" | "runtime-fallback";
};

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const text = (value: unknown, maximum = 500_000) => String(value ?? "").replace(/\r\n?/g, "\n").slice(0, maximum);

function resourceEndpoint(root: string, type: WordPressResourceType, resourceId?: string) {
  const collection = type === "page" ? "pages" : "posts";
  return `${root}/wp-json/wp/v2/${collection}${resourceId ? `/${encodeURIComponent(resourceId)}` : ""}`;
}

function basicAuthorization(username: string, password: string) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `Basic ${btoa(binary)}`;
}

async function wpFetch(credential: WordPressCredential, url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("Authorization", basicAuthorization(credential.username, credential.applicationPassword));
  const response = await fetch(url, {
    ...init,
    headers,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    let detail = "";
    try {
      const payload = await response.json() as { message?: string; code?: string };
      detail = payload.message || payload.code || "";
    } catch { detail = await response.text().catch(() => ""); }
    throw new Error(`WordPress rejected the request (HTTP ${response.status})${detail ? `: ${detail.slice(0, 300)}` : "."}`);
  }
  return response;
}

function rawField(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const row = value as Record<string, unknown>;
    return text(row.raw ?? row.rendered ?? "");
  }
  return text(value);
}

type WordPressSnapshotSelectors = { metaKeys?: string[]; restFieldNames?: string[] };

function boundedObservedValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return null;
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return typeof value === "string" ? String(value).slice(0, 40_000) : value;
  if (Array.isArray(value)) return value.slice(0, 80).map((item) => boundedObservedValue(item, depth + 1));
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 80)) output[key] = boundedObservedValue(item, depth + 1);
    return output;
  }
  return null;
}

function snapshotFromPayload(type: WordPressResourceType, payload: Record<string, unknown>, selectors: WordPressSnapshotSelectors = {}): WordPressResourceSnapshot {
  if (payload.id === undefined || payload.id === null) throw new Error("WordPress did not return a concrete resource ID.");
  const rawMeta = payload.meta && typeof payload.meta === "object" && !Array.isArray(payload.meta) ? payload.meta as Record<string, unknown> : {};
  const meta: Record<string, unknown> = {};
  for (const key of selectors.metaKeys || []) if (Object.prototype.hasOwnProperty.call(rawMeta, key)) meta[key] = boundedObservedValue(rawMeta[key]);
  const restFields: Record<string, unknown> = {};
  for (const key of selectors.restFieldNames || []) if (Object.prototype.hasOwnProperty.call(payload, key)) restFields[key] = boundedObservedValue(payload[key]);
  return {
    id: String(payload.id),
    type,
    link: String(payload.link || ""),
    status: String(payload.status || ""),
    slug: String(payload.slug || ""),
    title: rawField(payload.title),
    content: rawField(payload.content),
    excerpt: rawField(payload.excerpt),
    parent: Number(payload.parent || 0) || 0,
    featuredMedia: Number(payload.featured_media || 0) || 0,
    modifiedAt: String(payload.modified_gmt || payload.modified || ""),
    meta,
    restFields,
  };
}

function selectorsFromPayload(payload: WordPressMutationPayload): WordPressSnapshotSelectors {
  return {
    metaKeys: Object.keys(payload.meta || {}),
    restFieldNames: Object.keys(payload.restFields || {}),
  };
}

function requestPayload(input: WordPressMutationPayload) {
  return {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.content !== undefined ? { content: input.content } : {}),
    ...(input.excerpt !== undefined ? { excerpt: input.excerpt } : {}),
    ...(input.slug !== undefined ? { slug: input.slug } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.parent !== undefined ? { parent: input.parent } : {}),
    ...(input.featuredMedia !== undefined ? { featured_media: input.featuredMedia } : {}),
    ...(input.meta !== undefined ? { meta: input.meta } : {}),
    ...(input.restFields !== undefined ? input.restFields : {}),
  };
}

export async function resolveWordPressCredential(workspaceId: string, businessId: string): Promise<WordPressCredential> {
  const row = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, workspaceId), eq(providerConnections.businessId, businessId), eq(providerConnections.providerId, WORDPRESS_PROVIDER_ID)),
  });
  if (row?.status === "connected" && row.externalLocationName && row.externalAccountId && row.accessTokenEncrypted) {
    return {
      siteRoot: normalizeWordPressRoot(row.externalLocationName),
      username: row.externalAccountId,
      applicationPassword: await decryptCredential(row.accessTokenEncrypted),
      source: "business-connection",
    };
  }
  const site = runtimeValue("WORDPRESS_URL");
  const username = runtimeValue("WORDPRESS_USERNAME");
  const applicationPassword = runtimeValue("WORDPRESS_APPLICATION_PASSWORD");
  if (site && username && applicationPassword) {
    return { siteRoot: normalizeWordPressRoot(site), username, applicationPassword, source: "runtime-fallback" };
  }
  throw new Error("Connect WordPress for this managed business before preparing or executing website changes.");
}

export async function getWordPressResource(credential: WordPressCredential, type: WordPressResourceType, resourceId: string, selectors: WordPressSnapshotSelectors = {}) {
  if (!/^\d+$/.test(String(resourceId || ""))) throw new Error("A concrete WordPress post/page ID is required.");
  const response = await wpFetch(credential, `${resourceEndpoint(credential.siteRoot, type, resourceId)}?context=edit`, { method: "GET" });
  return snapshotFromPayload(type, await response.json() as Record<string, unknown>, selectors);
}

async function getWordPressResourceRaw(credential: WordPressCredential, type: WordPressResourceType, resourceId: string) {
  if (!/^\d+$/.test(String(resourceId || ""))) throw new Error("A concrete WordPress post/page ID is required.");
  const response = await wpFetch(credential, `${resourceEndpoint(credential.siteRoot, type, resourceId)}?context=edit`, { method: "GET" });
  return await response.json() as Record<string, unknown>;
}

export async function listWordPressResources(credential: WordPressCredential, type: WordPressResourceType, search = "") {
  const params = new URLSearchParams({ context: "edit", per_page: "50", orderby: "modified", order: "desc", _fields: "id,link,status,slug,title,modified_gmt,parent,featured_media" });
  if (search.trim()) params.set("search", search.trim().slice(0, 120));
  const response = await wpFetch(credential, `${resourceEndpoint(credential.siteRoot, type)}?${params}`, { method: "GET" });
  const rows = await response.json() as Array<Record<string, unknown>>;
  return rows.map((row) => snapshotFromPayload(type, row));
}

function metaKeysFromRaw(raw: Record<string, unknown>) {
  const meta = raw.meta && typeof raw.meta === "object" && !Array.isArray(raw.meta) ? raw.meta as Record<string, unknown> : {};
  return Object.keys(meta).filter((key) => /^[A-Za-z0-9_.:-]{1,180}$/.test(key)).slice(0, 120);
}

async function sampleMetaKeys(credential: WordPressCredential, type: WordPressResourceType) {
  const params = new URLSearchParams({ context: "edit", per_page: "1", orderby: "modified", order: "desc", _fields: "id,meta" });
  const response = await wpFetch(credential, `${resourceEndpoint(credential.siteRoot, type)}?${params}`, { method: "GET" });
  const rows = await response.json() as Array<Record<string, unknown>>;
  return rows.length ? metaKeysFromRaw(rows[0]) : [];
}

export async function discoverWordPressCapabilities(credential: WordPressCredential): Promise<WordPressCapabilitySnapshot> {
  const [rootResponse, pageOptionsResponse, postOptionsResponse, userResponse, pageMetaKeys, postMetaKeys] = await Promise.all([
    wpFetch(credential, `${credential.siteRoot}/wp-json/`, { method: "GET" }),
    wpFetch(credential, resourceEndpoint(credential.siteRoot, "page"), { method: "OPTIONS" }),
    wpFetch(credential, resourceEndpoint(credential.siteRoot, "post"), { method: "OPTIONS" }),
    wpFetch(credential, `${credential.siteRoot}/wp-json/wp/v2/users/me?context=edit`, { method: "GET" }),
    sampleMetaKeys(credential, "page").catch(() => []),
    sampleMetaKeys(credential, "post").catch(() => []),
  ]);
  const [rootIndex, pageOptions, postOptions, user] = await Promise.all([
    rootResponse.json(), pageOptionsResponse.json(), postOptionsResponse.json(), userResponse.json(),
  ]) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>, Record<string, unknown>];
  return deriveWordPressCapabilitySnapshot({
    siteRoot: credential.siteRoot, observedAt: now(), rootIndex, pageOptions, postOptions,
    userCapabilities: user.capabilities || {}, pageMetaKeys, postMetaKeys,
  });
}

export async function discoverManagedWordPressCapabilities(workspaceId: string, businessId: string) {
  return discoverWordPressCapabilities(await resolveWordPressCredential(workspaceId, businessId));
}

export async function getWordPressObservedEditableKeys(credential: WordPressCredential, type: WordPressResourceType, resourceId: string) {
  const raw = await getWordPressResourceRaw(credential, type, resourceId);
  return { metaKeys: metaKeysFromRaw(raw), raw };
}

export async function saveWordPressConnection(input: { workspaceId: string; businessId: string; siteUrl: string; username: string; applicationPassword: string; actor: string }) {
  const siteRoot = normalizeWordPressRoot(input.siteUrl);
  const username = input.username.trim().slice(0, 200);
  const applicationPassword = input.applicationPassword.trim();
  if (!username || !applicationPassword) throw new Error("WordPress username and Application Password are required.");
  const [workspace, business, lifecycle] = await Promise.all([
    getDb().query.workspaces.findFirst({ where: eq(workspaces.id, input.workspaceId) }),
    getDb().query.businesses.findFirst({ where: and(eq(businesses.id, input.businessId), eq(businesses.workspaceId, input.workspaceId)) }),
    getDb().query.businessLifecycleProfiles.findFirst({ where: eq(businessLifecycleProfiles.businessId, input.businessId) }),
  ]);
  if (!workspace || !business) throw new Error("This WordPress connection does not belong to the selected workspace/business.");
  if (lifecycle?.mode !== "managed-client") throw new Error("WordPress write credentials may only be connected after the prospect is explicitly converted to a managed client.");
  const credential: WordPressCredential = { siteRoot, username, applicationPassword, source: "business-connection" };
  const response = await wpFetch(credential, `${siteRoot}/wp-json/wp/v2/users/me?context=edit&_fields=id,name,slug,link,capabilities`, { method: "GET" });
  const user = await response.json() as { id?: number; name?: string; slug?: string };
  if (!user.id) throw new Error("WordPress did not return the authenticated user.");
  const timestamp = now();
  const values = {
    status: "connected",
    accessTokenEncrypted: await encryptCredential(applicationPassword),
    refreshTokenEncrypted: "",
    accessTokenExpiresAt: null,
    scopesJson: JSON.stringify(["wp/v2:read", "wp/v2:edit_posts", "wp/v2:edit_pages"]),
    tokenType: "Basic",
    externalAccountId: username,
    externalLocationName: siteRoot,
    externalLocationLabel: `${user.name || user.slug || username} · ${new URL(siteRoot).hostname}`,
    lastError: "",
    connectedBy: input.actor,
    connectedAt: timestamp,
    refreshedAt: timestamp,
    revokedAt: null,
    updatedAt: timestamp,
  };
  const existing = await getDb().query.providerConnections.findFirst({ where: and(eq(providerConnections.workspaceId, input.workspaceId), eq(providerConnections.businessId, input.businessId), eq(providerConnections.providerId, WORDPRESS_PROVIDER_ID)) });
  if (existing) await getDb().update(providerConnections).set(values).where(eq(providerConnections.id, existing.id));
  else await getDb().insert(providerConnections).values({ id: id("provider_connection"), workspaceId: input.workspaceId, businessId: input.businessId, providerId: WORDPRESS_PROVIDER_ID, ...values, createdAt: timestamp });
  return { status: "connected", siteRoot, username, label: values.externalLocationLabel, userId: String(user.id), boundary: WORDPRESS_MANAGED_BOUNDARY };
}

export async function disconnectWordPressConnection(workspaceId: string, businessId: string) {
  const row = await getDb().query.providerConnections.findFirst({ where: and(eq(providerConnections.workspaceId, workspaceId), eq(providerConnections.businessId, businessId), eq(providerConnections.providerId, WORDPRESS_PROVIDER_ID)) });
  if (!row) return { disconnected: true };
  const timestamp = now();
  await getDb().update(providerConnections).set({ status: "disconnected", accessTokenEncrypted: "", refreshTokenEncrypted: "", lastError: "", revokedAt: timestamp, updatedAt: timestamp }).where(eq(providerConnections.id, row.id));
  return { disconnected: true };
}

export type WordPressMediaSnapshot = {
  id: string; slug: string; sourceUrl: string; altText: string; mimeType: string; title: string; modifiedAt: string;
};

function mediaSnapshotFromPayload(payload: Record<string, unknown>): WordPressMediaSnapshot {
  if (payload.id === undefined || payload.id === null) throw new Error("WordPress did not return a concrete media ID.");
  return {
    id: String(payload.id),
    slug: String(payload.slug || ""),
    sourceUrl: String(payload.source_url || ""),
    altText: String(payload.alt_text || ""),
    mimeType: String(payload.mime_type || ""),
    title: rawField(payload.title),
    modifiedAt: String(payload.modified_gmt || payload.modified || ""),
  };
}

export async function getWordPressMedia(credential: WordPressCredential, mediaId: string) {
  if (!/^\d+$/.test(String(mediaId || ""))) throw new Error("A concrete WordPress media ID is required.");
  const response = await wpFetch(credential, `${credential.siteRoot}/wp-json/wp/v2/media/${encodeURIComponent(mediaId)}?context=edit`, { method: "GET" });
  return mediaSnapshotFromPayload(await response.json() as Record<string, unknown>);
}

async function findWordPressMediaBySlug(credential: WordPressCredential, slug: string) {
  const params = new URLSearchParams({ context: "edit", slug, per_page: "5" });
  const response = await wpFetch(credential, `${credential.siteRoot}/wp-json/wp/v2/media?${params}`, { method: "GET" });
  const rows = await response.json() as Array<Record<string, unknown>>;
  const exact = rows.map(mediaSnapshotFromPayload).find((item) => item.slug === slug);
  return exact || null;
}

async function sha256Bytes(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function loadRightsConfirmedAsset(workspaceId: string, businessId: string, assetId: string) {
  const asset = await getDb().query.siteStudioAssets.findFirst({ where: eq(siteStudioAssets.id, assetId) });
  if (!asset || asset.workspaceId !== workspaceId || asset.businessId !== businessId || asset.status !== "ready") throw new Error("The selected rights-confirmed Website Studio asset is not available for this managed business.");
  if (!asset.rightsConfirmedBy || !asset.rightsConfirmedAt) throw new Error("The selected website asset has no durable media-rights confirmation.");
  if (!asset.contentType.startsWith("image/")) throw new Error("Governed WordPress media upload currently accepts rights-confirmed image assets only.");
  if (!asset.altText.trim()) throw new Error("Add useful alternative text to this image in Website Studio before WordPress upload.");
  if (!env.BUCKET) throw new Error("Website media storage is unavailable in this Growth OS deployment.");
  const object = await env.BUCKET.get(asset.artifactKey);
  if (!object) throw new Error("The selected Website Studio asset file is missing from durable storage.");
  const bytes = await object.arrayBuffer();
  if (bytes.byteLength !== asset.sizeBytes) throw new Error("The durable website asset size no longer matches its approved asset record.");
  return { asset, bytes, sha256: await sha256Bytes(bytes) };
}

export async function prepareWordPressMediaBinding(workspaceId: string, businessId: string, assetId: string, preparedAt = now()): Promise<WordPressMediaBinding> {
  const { asset, sha256 } = await loadRightsConfirmedAsset(workspaceId, businessId, assetId);
  return {
    schemaVersion: 1,
    sourceAssetId: asset.id,
    sourceSha256: sha256,
    deterministicSlug: wordPressMediaSlug(sha256),
    fileName: asset.fileName,
    contentType: asset.contentType,
    sizeBytes: asset.sizeBytes,
    altText: asset.altText.trim().slice(0, 220),
    bindAs: "featured-media",
    preparedAt,
  };
}

async function ensureWordPressMediaBinding(credential: WordPressCredential, workspaceId: string, businessId: string, binding: WordPressMediaBinding) {
  const currentAsset = await loadRightsConfirmedAsset(workspaceId, businessId, binding.sourceAssetId);
  if (currentAsset.sha256 !== binding.sourceSha256 || currentAsset.asset.fileName !== binding.fileName || currentAsset.asset.contentType !== binding.contentType || currentAsset.asset.sizeBytes !== binding.sizeBytes) {
    throw new Error("The rights-confirmed source media changed after approval. Re-prepare and re-authorize the WordPress action.");
  }
  let media = await findWordPressMediaBySlug(credential, binding.deterministicSlug);
  if (!media) {
    const params = new URLSearchParams({ slug: binding.deterministicSlug, alt_text: binding.altText, title: binding.fileName.replace(/\.[^.]+$/, "") });
    const safeName = binding.fileName.replace(/["\r\n]/g, "_");
    const response = await wpFetch(credential, `${credential.siteRoot}/wp-json/wp/v2/media?${params}`, {
      method: "POST",
      headers: {
        "Content-Type": binding.contentType,
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
      body: currentAsset.bytes,
    });
    media = mediaSnapshotFromPayload(await response.json() as Record<string, unknown>);
  }
  if (media.slug !== binding.deterministicSlug || media.altText !== binding.altText) {
    const response = await wpFetch(credential, `${credential.siteRoot}/wp-json/wp/v2/media/${encodeURIComponent(media.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: binding.deterministicSlug, alt_text: binding.altText }) });
    media = mediaSnapshotFromPayload(await response.json() as Record<string, unknown>);
  }
  if (media.slug !== binding.deterministicSlug || media.altText !== binding.altText || (media.mimeType && media.mimeType !== binding.contentType)) {
    throw new Error("The reconciled WordPress media item does not match the exact approved media contract.");
  }
  return media;
}

export async function executeLockedWordPressMutation(input: { workspaceId: string; businessId: string; implementation: LockedWordPressMutation }) {
  const implementation = input.implementation;
  if (!["wordpress-content-mutation", "wordpress-content-rollback"].includes(implementation.kind)) throw new Error("The approved action does not contain a WordPress mutation contract.");
  const credential = await resolveWordPressCredential(input.workspaceId, input.businessId);
  if (normalizeWordPressRoot(implementation.siteRoot) !== credential.siteRoot) throw new Error("The WordPress connection changed after approval. Re-prepare and re-authorize the action.");
  const payload = normalizeWordPressMutationPayload(implementation.payload, { allowEmpty: Boolean(implementation.mediaBinding) });
  if (implementation.semanticMapping || implementation.mediaBinding) {
    const capabilities = await discoverWordPressCapabilities(credential);
    if (implementation.mode !== "create" && implementation.resourceId) {
      const observed = await getWordPressObservedEditableKeys(credential, implementation.resourceType, implementation.resourceId);
      const cap = implementation.resourceType === "post" ? capabilities.post : capabilities.page;
      cap.observedMetaKeys = Array.from(new Set([...cap.observedMetaKeys, ...observed.metaKeys])).sort();
    }
    if (implementation.semanticMapping) {
      const path = implementation.semanticMapping.fieldPath || "";
      const mapped = path.startsWith("meta.") ? payload.meta?.[path.slice(5)] : path.startsWith("rest.") ? payload.restFields?.[path.slice(5)] : undefined;
      validateSemanticMapping({ actionType: implementation.canonicalActionType, resourceType: implementation.resourceType, mapping: implementation.semanticMapping, capabilities, hasMappedPayloadValue: implementation.semanticMapping.purpose === "internal-link" ? true : mapped !== undefined });
    }
    if (implementation.mediaBinding && !capabilities.media.uploadSupported) throw new Error("WordPress media-upload capability is no longer available for the approved connection. Reconcile permissions and prepare a new action before retrying.");
  }
  const media = implementation.mediaBinding
    ? await ensureWordPressMediaBinding(credential, input.workspaceId, input.businessId, implementation.mediaBinding)
    : null;
  const effectivePayload = media && implementation.mediaBinding?.bindAs === "featured-media"
    ? { ...payload, featuredMedia: Number(media.id) }
    : payload;
  const selectors = selectorsFromPayload(effectivePayload);

  if (implementation.mode === "create") {
    const response = await wpFetch(credential, resourceEndpoint(credential.siteRoot, implementation.resourceType), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(requestPayload(effectivePayload)),
    });
    const created = snapshotFromPayload(implementation.resourceType, await response.json() as Record<string, unknown>, selectors);
    const observed = await getWordPressResource(credential, implementation.resourceType, created.id, selectors);
    return { operation: "create", resourceId: created.id, resourceType: implementation.resourceType, externalId: created.id, targetUrl: observed.link, after: observed, afterFingerprint: await fingerprintWordPressSnapshot(observed), mediaId: media?.id || "", mediaSlug: media?.slug || "", mediaSourceUrl: media?.sourceUrl || "", idempotent: false };
  }

  const resourceId = String(implementation.resourceId || "");
  const current = await getWordPressResource(credential, implementation.resourceType, resourceId, selectors);
  if (wordPressSnapshotMatchesPayload(current, effectivePayload)) {
    return { operation: implementation.mode, resourceId, resourceType: implementation.resourceType, externalId: resourceId, targetUrl: current.link, before: current, after: current, afterFingerprint: await fingerprintWordPressSnapshot(current), mediaId: media?.id || "", mediaSlug: media?.slug || "", mediaSourceUrl: media?.sourceUrl || "", idempotent: true };
  }
  const currentFingerprint = await fingerprintWordPressSnapshot(current);
  const expectedFingerprint = implementation.mode === "rollback" ? implementation.expectedCurrentFingerprint : implementation.beforeFingerprint;
  if (!expectedFingerprint || currentFingerprint !== expectedFingerprint) {
    throw new Error("WordPress content changed after the approved contract was prepared. Growth OS refused to overwrite the newer live state; refresh the resource and approve a new action.");
  }
  const response = await wpFetch(credential, resourceEndpoint(credential.siteRoot, implementation.resourceType, resourceId), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(requestPayload(effectivePayload)),
  });
  const mutationResponse = snapshotFromPayload(implementation.resourceType, await response.json() as Record<string, unknown>, selectors);
  const after = await getWordPressResource(credential, implementation.resourceType, resourceId, selectors);
  return { operation: implementation.mode, resourceId, resourceType: implementation.resourceType, externalId: resourceId, targetUrl: after.link || mutationResponse.link, before: current, after, beforeFingerprint: currentFingerprint, afterFingerprint: await fingerprintWordPressSnapshot(after), mediaId: media?.id || "", mediaSlug: media?.slug || "", mediaSourceUrl: media?.sourceUrl || "", idempotent: false };
}

