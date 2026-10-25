export const WORDPRESS_RICH_EXECUTION_VERSION = "9.47" as const;
export const WORDPRESS_RICH_BOUNDARY =
  "v9.47 discovers the exact REST capabilities exposed by each managed WordPress site before enabling rich writes. Custom/meta fields are writable only when the authenticated REST schema exposes the container/field and the selected key is observed. Rights-confirmed media is hash-locked before approval and reconciled by a deterministic hash-derived WordPress slug. No plugin name implies a capability.";

export type WordPressResourceType = "page" | "post";
export type WordPressSemanticPurpose = "meta-description" | "canonical" | "schema" | "internal-link";

export type WordPressFieldDescriptor = {
  name: string;
  type: string;
  readonly: boolean;
  source: "core" | "custom-rest-field" | "meta-container";
};

export type WordPressResourceCapabilities = {
  resourceType: WordPressResourceType;
  endpoint: string;
  writableFields: string[];
  customWritableFields: WordPressFieldDescriptor[];
  metaContainerWritable: boolean;
  registeredMetaKeys: string[];
  observedMetaKeys: string[];
};

export type WordPressCapabilitySnapshot = {
  schemaVersion: 1;
  engineVersion: typeof WORDPRESS_RICH_EXECUTION_VERSION;
  siteRoot: string;
  observedAt: string;
  namespaces: string[];
  routeCount: number;
  media: {
    endpoint: string;
    routePresent: boolean;
    createRoutePresent: boolean;
    userCanUpload: boolean;
    uploadSupported: boolean;
  };
  page: WordPressResourceCapabilities;
  post: WordPressResourceCapabilities;
  redirectRouteCandidates: string[];
  boundary: string;
};

export type WordPressMediaBinding = {
  schemaVersion: 1;
  sourceAssetId: string;
  sourceSha256: string;
  deterministicSlug: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  altText: string;
  bindAs: "featured-media";
  preparedAt: string;
};

export type WordPressSemanticMapping = {
  purpose: WordPressSemanticPurpose;
  fieldPath?: string;
  publicExpectedValue?: string;
  schemaType?: string;
  internalLinkHref?: string;
  internalLinkAnchor?: string;
};

const CORE_POST_FIELDS = new Set([
  "date", "date_gmt", "slug", "status", "password", "title", "content", "author",
  "excerpt", "featured_media", "comment_status", "ping_status", "format", "sticky",
  "template", "parent", "menu_order", "categories", "tags", "meta",
]);

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const array = (value: unknown) => Array.isArray(value) ? value : [];
const text = (value: unknown, max = 300) => String(value ?? "").trim().slice(0, max);

function routeMethods(routeValue: unknown) {
  const row = record(routeValue);
  const direct = array(row.methods).map(String);
  const endpoints = array(row.endpoints).flatMap((entry) => array(record(entry).methods).map(String));
  return new Set([...direct, ...endpoints].map((method) => method.toUpperCase()));
}

function schemaProperties(optionsValue: unknown) {
  const body = record(optionsValue);
  const schema = record(body.schema);
  return record(schema.properties);
}

function descriptor(name: string, value: unknown): WordPressFieldDescriptor {
  const row = record(value);
  return {
    name,
    type: text(row.type || (Array.isArray(row.type) ? (row.type as unknown[]).join("|") : "unknown"), 80) || "unknown",
    readonly: row.readonly === true,
    source: name === "meta" ? "meta-container" : CORE_POST_FIELDS.has(name) ? "core" : "custom-rest-field",
  };
}

function resourceCapabilities(type: WordPressResourceType, optionsValue: unknown, observedMetaKeysValue: unknown): WordPressResourceCapabilities {
  const properties = schemaProperties(optionsValue);
  const fields = Object.entries(properties).map(([name, value]) => descriptor(name, value));
  const writable = fields.filter((field) => !field.readonly);
  const metaSchema = record(properties.meta);
  const registeredMetaKeys = Object.keys(record(metaSchema.properties)).filter((key) => /^[A-Za-z0-9_.:-]{1,180}$/.test(key)).slice(0, 120).sort();
  const observedMetaKeys = array(observedMetaKeysValue)
    .map((value) => text(value, 180))
    .filter((value) => /^[A-Za-z0-9_.:-]+$/.test(value))
    .slice(0, 120)
    .sort();
  return {
    resourceType: type,
    endpoint: `/wp-json/wp/v2/${type === "page" ? "pages" : "posts"}`,
    writableFields: writable.map((field) => field.name).sort(),
    customWritableFields: writable.filter((field) => field.source === "custom-rest-field").sort((a, b) => a.name.localeCompare(b.name)),
    metaContainerWritable: writable.some((field) => field.name === "meta"),
    registeredMetaKeys,
    observedMetaKeys,
  };
}

export function deriveWordPressCapabilitySnapshot(input: {
  siteRoot: string;
  observedAt: string;
  rootIndex: unknown;
  pageOptions: unknown;
  postOptions: unknown;
  userCapabilities: unknown;
  pageMetaKeys?: unknown;
  postMetaKeys?: unknown;
}): WordPressCapabilitySnapshot {
  const root = record(input.rootIndex);
  const routes = record(root.routes);
  const routeNames = Object.keys(routes).sort();
  const mediaRoute = routes["/wp/v2/media"];
  const mediaMethods = routeMethods(mediaRoute);
  const userCaps = record(input.userCapabilities);
  const namespaces = array(root.namespaces).map((value) => text(value, 120)).filter(Boolean).slice(0, 120);
  const redirectRouteCandidates = routeNames
    .filter((name) => /redirect|redirection|rank-math.*redirection|yoast.*redirect/i.test(name))
    .slice(0, 80);
  return {
    schemaVersion: 1,
    engineVersion: WORDPRESS_RICH_EXECUTION_VERSION,
    siteRoot: input.siteRoot,
    observedAt: input.observedAt,
    namespaces,
    routeCount: routeNames.length,
    media: {
      endpoint: "/wp-json/wp/v2/media",
      routePresent: Boolean(mediaRoute),
      createRoutePresent: mediaMethods.has("POST"),
      userCanUpload: userCaps.upload_files === true,
      uploadSupported: Boolean(mediaRoute) && mediaMethods.has("POST") && userCaps.upload_files === true,
    },
    page: resourceCapabilities("page", input.pageOptions, input.pageMetaKeys),
    post: resourceCapabilities("post", input.postOptions, input.postMetaKeys),
    redirectRouteCandidates,
    boundary: WORDPRESS_RICH_BOUNDARY,
  };
}

export function wordPressMediaSlug(sha256: string) {
  const clean = String(sha256 || "").toLowerCase().replace(/[^a-f0-9]/g, "");
  if (clean.length !== 64) throw new Error("A full SHA-256 digest is required for a governed WordPress media slug.");
  return `growthos-${clean.slice(0, 24)}`;
}

export function richSemanticPurposesForAction(actionTypeValue: unknown): WordPressSemanticPurpose[] {
  const actionType = text(actionTypeValue, 180);
  if (actionType === "website.page.update-meta") return ["meta-description"];
  if (actionType === "website.page.add-canonical") return ["canonical"];
  if (actionType === "search.snippet.optimize") return ["meta-description"];
  if (["website.schema.update", "website.page.update-schema"].includes(actionType)) return ["schema"];
  if (["website.internal_links.update", "website.page.internal-link.update"].includes(actionType)) return ["internal-link"];
  return [];
}

export function richFieldAllowed(capabilities: WordPressCapabilitySnapshot, resourceType: WordPressResourceType, fieldPathValue: unknown) {
  const fieldPath = text(fieldPathValue, 240);
  const cap = resourceType === "post" ? capabilities.post : capabilities.page;
  if (fieldPath.startsWith("meta.")) {
    const key = fieldPath.slice(5);
    return cap.metaContainerWritable && (cap.registeredMetaKeys.includes(key) || cap.observedMetaKeys.includes(key));
  }
  if (fieldPath.startsWith("rest.")) {
    const key = fieldPath.slice(5);
    return cap.customWritableFields.some((field) => field.name === key && !field.readonly);
  }
  return false;
}

export function validateSemanticMapping(input: {
  actionType: unknown;
  resourceType: WordPressResourceType;
  mapping: WordPressSemanticMapping;
  capabilities: WordPressCapabilitySnapshot;
  hasMappedPayloadValue: boolean;
}) {
  const allowed = richSemanticPurposesForAction(input.actionType);
  if (!allowed.includes(input.mapping.purpose)) throw new Error("This canonical Growth Action does not permit the selected rich WordPress semantic purpose.");
  if (input.mapping.purpose === "internal-link") {
    if (!/^https?:\/\//i.test(text(input.mapping.internalLinkHref, 1000)) || !text(input.mapping.internalLinkAnchor, 400)) {
      throw new Error("Internal-link verification requires an exact HTTP(S) href and non-empty anchor text.");
    }
    return true;
  }
  if (!input.mapping.fieldPath || !richFieldAllowed(input.capabilities, input.resourceType, input.mapping.fieldPath)) {
    throw new Error("The selected WordPress REST/meta field is not proven writable by this site's authenticated REST capability snapshot.");
  }
  if (!input.hasMappedPayloadValue) throw new Error("The exact mapped WordPress REST/meta field value must be included in the approved payload.");
  if (input.mapping.purpose === "schema" && !text(input.mapping.schemaType, 160)) throw new Error("Schema verification requires the exact schema type expected on the public page.");
  return true;
}
