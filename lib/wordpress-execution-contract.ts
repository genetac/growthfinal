export const WORDPRESS_MANAGED_EXECUTION_VERSION = "9.47" as const;
export const WORDPRESS_PROVIDER_ID = "wordpress" as const;
export const WORDPRESS_MANAGED_BOUNDARY =
  "v9.47 keeps WordPress credentials outside GrowthAction/workflow state and extends exact resource contracts with capability-proven REST/meta fields plus optional rights-confirmed featured-media binding. Existing-resource writes remain precondition-fingerprinted and rollback preserves the exact pre-change resource state.";

export type WordPressResourceType = "page" | "post";
export type WordPressPublishStatus = "draft" | "pending" | "private" | "publish";

import type { WordPressMediaBinding, WordPressSemanticMapping } from "./wordpress-rich-contract";

export type WordPressResourceSnapshot = {
  id: string;
  type: WordPressResourceType;
  link: string;
  status: string;
  slug: string;
  title: string;
  content: string;
  excerpt: string;
  parent: number;
  featuredMedia: number;
  modifiedAt: string;
  meta: Record<string, unknown>;
  restFields: Record<string, unknown>;
};

export type WordPressMutationPayload = {
  title?: string;
  content?: string;
  excerpt?: string;
  slug?: string;
  status?: WordPressPublishStatus;
  parent?: number;
  featuredMedia?: number;
  meta?: Record<string, unknown>;
  restFields?: Record<string, unknown>;
};

export type LockedWordPressMutation = {
  schemaVersion: 1;
  kind: "wordpress-content-mutation" | "wordpress-content-rollback";
  mode: "create" | "update" | "rollback";
  canonicalActionType: string;
  resourceType: WordPressResourceType;
  resourceId?: string;
  siteRoot: string;
  beforeFingerprint?: string;
  expectedCurrentFingerprint?: string;
  payload: WordPressMutationPayload;
  preparedAt: string;
  sourceWorkflowId?: string;
  mediaBinding?: WordPressMediaBinding;
  semanticMapping?: WordPressSemanticMapping;
};
export type WordPressCoreActionSupport = {
  supported: boolean;
  reason: string;
  semanticRule?: string;
};

export function wordPressCoreActionSupport(actionTypeValue: unknown): WordPressCoreActionSupport {
  const actionType = String(actionTypeValue || "").trim();
  const exact: Record<string, WordPressCoreActionSupport> = {
    "website.page.fix-h1": { supported: true, reason: "The approved WordPress content/title fields can implement this page-content action; public H1 structure is re-observed after publication.", semanticRule: "website.check.single-h1" },
    "website.page.optimize-search-intent": { supported: true, reason: "The approved page title/content/excerpt can implement the content change; search outcome measurement remains separate." },
    "website.conversion.improve": { supported: true, reason: "The approved page/post content can implement an exact conversion-content change; conversion outcome measurement remains separate." },
    "website.entity.align": { supported: true, reason: "The approved visible page/post content can implement exact entity text changes; broader entity consistency remains separately measured." },
    "website.page.create": { supported: true, reason: "WordPress core can create an exact page resource." },
    "website.page.update": { supported: true, reason: "WordPress core can update an exact page resource." },
    "website.post.create": { supported: true, reason: "WordPress core can create an exact post resource." },
    "website.post.update": { supported: true, reason: "WordPress core can update an exact post resource." },
    "website.post.publish": { supported: true, reason: "WordPress core can publish an exact post resource." },
    "website.content.update": { supported: true, reason: "WordPress core can update exact page/post content fields." },
  };
  if (exact[actionType]) return exact[actionType];
  if (actionType === "website.wordpress.rollback") return { supported: true, reason: "Protected rollback restores the exact locked WordPress pre-change snapshot." };
  if (actionType.startsWith("website.release.")) return { supported: false, reason: "Managed-site release actions belong to the Growth OS Managed Site connector, not WordPress core content." };
  if (actionType.startsWith("website.technical.")) return { supported: false, reason: "This technical action is not represented by WordPress core page/post fields and needs a specific technical connector capability." };
  if (actionType.startsWith("website.performance.")) return { supported: false, reason: "Performance remediation cannot be proven from a generic WordPress page/post mutation." };
  if (["website.page.add-canonical", "website.page.update-meta"].includes(actionType)) return { supported: false, reason: "Head metadata is theme/plugin dependent; v9.47 core refuses to treat WordPress core content fields as canonical/meta-description control." };
  if (["website.domain.verify", "website.site.create"].includes(actionType)) return { supported: false, reason: "This action is broader than one WordPress page/post resource and needs a different governed execution contract." };
  return { supported: false, reason: "No v9.47 WordPress-core semantic mapping exists for this canonical action type. Keep it manual/partial until a specific capability is implemented." };
}


const text = (value: unknown, maximum = 500_000) => String(value ?? "").replace(/\r\n?/g, "\n").slice(0, maximum);

export function normalizeWordPressRoot(value: unknown) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("WordPress site URL is required.");
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); }
  catch { throw new Error("Enter a valid WordPress site URL."); }
  const localhost = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(localhost && url.protocol === "http:")) {
    throw new Error("WordPress Application Password connections require HTTPS, except localhost development.");
  }
  url.hash = "";
  url.search = "";
  return url.origin + url.pathname.replace(/\/+$/g, "");
}

function canonicalSnapshot(snapshot: WordPressResourceSnapshot) {
  return {
    id: snapshot.id,
    type: snapshot.type,
    status: snapshot.status,
    slug: snapshot.slug,
    title: text(snapshot.title),
    content: text(snapshot.content),
    excerpt: text(snapshot.excerpt),
    parent: snapshot.parent || 0,
    featuredMedia: snapshot.featuredMedia || 0,
    meta: snapshot.meta || {},
    restFields: snapshot.restFields || {},
  };
}

export async function fingerprintWordPressSnapshot(snapshot: WordPressResourceSnapshot) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(canonicalSnapshot(snapshot))));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function boundedJson(value: unknown, depth = 0): unknown {
  if (depth > 5) throw new Error("WordPress REST field data is too deeply nested.");
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("WordPress REST numeric field must be finite.");
    return value;
  }
  if (typeof value === "string") return value.slice(0, 40_000);
  if (Array.isArray(value)) return value.slice(0, 80).map((item) => boundedJson(item, depth + 1));
  if (value && typeof value === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 80)) {
      if (!["__proto__", "prototype", "constructor"].includes(key) && /^[A-Za-z0-9_.:-]{1,180}$/.test(key)) output[key] = boundedJson(item, depth + 1);
    }
    return output;
  }
  throw new Error("WordPress REST field contains an unsupported JSON value.");
}

export function normalizeWordPressMutationPayload(input: WordPressMutationPayload, options: { allowEmpty?: boolean } = {}): WordPressMutationPayload {
  const output: WordPressMutationPayload = {};
  if (input.title !== undefined) output.title = text(input.title, 1_000).trim();
  if (input.content !== undefined) output.content = text(input.content, 600_000);
  if (input.excerpt !== undefined) output.excerpt = text(input.excerpt, 10_000);
  if (input.slug !== undefined) output.slug = text(input.slug, 240).trim();
  if (input.status !== undefined) {
    if (!["draft", "pending", "private", "publish"].includes(input.status)) throw new Error("Unsupported WordPress publication status.");
    output.status = input.status;
  }
  if (input.parent !== undefined) output.parent = Math.max(0, Math.trunc(Number(input.parent) || 0));
  if (input.featuredMedia !== undefined) output.featuredMedia = Math.max(0, Math.trunc(Number(input.featuredMedia) || 0));
  if (input.meta !== undefined) output.meta = boundedJson(input.meta) as Record<string, unknown>;
  if (input.restFields !== undefined) output.restFields = boundedJson(input.restFields) as Record<string, unknown>;
  if (!Object.keys(output).length && !options.allowEmpty) throw new Error("At least one exact WordPress field must be supplied.");
  return output;
}

export function wordPressSnapshotMatchesPayload(snapshot: WordPressResourceSnapshot, payloadValue: WordPressMutationPayload) {
  const payload = normalizeWordPressMutationPayload(payloadValue, { allowEmpty: true });
  if (payload.title !== undefined && text(snapshot.title).trim() !== text(payload.title).trim()) return false;
  if (payload.content !== undefined && text(snapshot.content) !== text(payload.content)) return false;
  if (payload.excerpt !== undefined && text(snapshot.excerpt) !== text(payload.excerpt)) return false;
  if (payload.slug !== undefined && snapshot.slug !== payload.slug) return false;
  if (payload.status !== undefined && snapshot.status !== payload.status) return false;
  if (payload.parent !== undefined && snapshot.parent !== payload.parent) return false;
  if (payload.featuredMedia !== undefined && snapshot.featuredMedia !== payload.featuredMedia) return false;
  if (payload.meta !== undefined && JSON.stringify(snapshot.meta || {}) !== JSON.stringify(payload.meta)) return false;
  if (payload.restFields !== undefined && JSON.stringify(snapshot.restFields || {}) !== JSON.stringify(payload.restFields)) return false;
  return true;
}
