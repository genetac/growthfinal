import { env } from "cloudflare:workers";
import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  businesses,
  siteStudioAssets,
  siteStudioMenuItems,
  siteStudioProfiles,
  usageEvents,
  workspaces,
} from "@/db/schema";
import type {
  Business,
  SiteStudioAsset,
  SiteStudioBrief,
  SiteStudioDesignTokens,
  SiteStudioMenuItem,
  SiteStudioState,
  SiteTemplateSummary,
  Strategy,
} from "./types";
import { runtimeValue } from "./runtime";
import {
  primaryAIConnectionSummary,
  resolvePrimaryAIConnection,
  runPrimaryAIText,
} from "./ai-provider-connections";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

type TemplateDefinition = Omit<SiteTemplateSummary, "recommended"> & {
  pageLabel: string;
  layout: "editorial" | "nocturne" | "trust" | "bold";
};

export type SiteStudioContent = {
  language: string;
  hero: {
    eyebrow: string;
    headline: string;
    description: string;
    ctaLabel: string;
  };
  offers: Array<{ title: string; description: string }>;
  proofPoints: string[];
  about: { title: string; body: string };
  contact: { title: string; body: string };
  faq: Array<{ question: string; answer: string }>;
  servicePageTitle: string;
  servicePageIntro: string;
  menuPageTitle: string;
  menuPageIntro: string;
  privacySummary: string;
  truthBoundary: string;
};

export type SiteStudioPublishAsset = SiteStudioAsset & {
  publishPath: string;
};

export type SiteStudioComposition = {
  profile: SiteStudioState["profile"];
  template: TemplateDefinition;
  brief: SiteStudioBrief;
  designTokens: SiteStudioDesignTokens;
  content: SiteStudioContent;
  assets: SiteStudioPublishAsset[];
  menuItems: SiteStudioMenuItem[];
  generator: "primary-ai" | "openai" | "local-template" | "external-adapter";
  model: string;
};

const templates: TemplateDefinition[] = [
  {
    id: "restaurant-editorial",
    name: "Restaurant Editorial",
    vertical: "restaurant",
    description:
      "Warm, image-led hospitality layout for menus, reservations, private events and local discovery.",
    capabilities: ["Menu", "Reservations", "Gallery", "Private events", "Local schema"],
    pageLabel: "Menu and experiences",
    layout: "editorial",
    tokens: {
      ink: "#1f2622",
      paper: "#f7f0e5",
      accent: "#b85f3d",
      surface: "#fffaf2",
      radius: "rounded",
      density: "airy",
      heroLayout: "split",
      styleNotes: "Warm editorial hospitality with generous food photography.",
    },
  },
  {
    id: "restaurant-nocturne",
    name: "Restaurant Nocturne",
    vertical: "restaurant",
    description:
      "Dark cinematic restaurant direction for evening dining, bars and premium concepts.",
    capabilities: ["Menu", "Reservations", "Gallery", "Events", "Local schema"],
    pageLabel: "Menu and experiences",
    layout: "nocturne",
    tokens: {
      ink: "#f6efe2",
      paper: "#121816",
      accent: "#d99b63",
      surface: "#1c2421",
      radius: "soft",
      density: "balanced",
      heroLayout: "image-first",
      styleNotes: "Dark cinematic dining atmosphere with restrained luxury.",
    },
  },
  {
    id: "local-service-trust",
    name: "Local Service Trust",
    vertical: "local-service",
    description:
      "Calm credibility-first website for trades, clinics, consultants and appointment businesses.",
    capabilities: ["Services", "Quote path", "Service areas", "FAQ", "Local schema"],
    pageLabel: "Services",
    layout: "trust",
    tokens: {
      ink: "#172421",
      paper: "#f5f1e9",
      accent: "#d47751",
      surface: "#fffdf8",
      radius: "rounded",
      density: "airy",
      heroLayout: "editorial",
      styleNotes: "Evidence-led local trust with editorial typography.",
    },
  },
  {
    id: "local-service-bold",
    name: "Local Service Bold",
    vertical: "local-service",
    description:
      "High-contrast conversion layout for urgent services, home improvement and lead generation.",
    capabilities: ["Services", "Quote path", "Service areas", "FAQ", "Local schema"],
    pageLabel: "Services",
    layout: "bold",
    tokens: {
      ink: "#101b20",
      paper: "#eef2ef",
      accent: "#e15e35",
      surface: "#ffffff",
      radius: "sharp",
      density: "compact",
      heroLayout: "split",
      styleNotes: "Direct, high-contrast conversion system with clear actions.",
    },
  },
];

const clean = (value: unknown, limit = 500) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, limit)
    : "";

const cleanLines = (value: unknown, limit = 12) => {
  const source = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\r?\n|;/)
      : [];
  return source
    .map((item) => clean(item, 240))
    .filter(Boolean)
    .slice(0, limit);
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function jsonRecord(value: string) {
  try {
    return record(JSON.parse(value));
  } catch {
    return {};
  }
}

function hex(value: unknown, fallback: string) {
  const candidate = clean(value, 7);
  return /^#[0-9a-f]{6}$/i.test(candidate) ? candidate.toLowerCase() : fallback;
}

function radius(value: unknown): SiteStudioDesignTokens["radius"] {
  return ["soft", "rounded", "sharp"].includes(String(value))
    ? (value as SiteStudioDesignTokens["radius"])
    : "rounded";
}

function density(value: unknown): SiteStudioDesignTokens["density"] {
  return ["airy", "balanced", "compact"].includes(String(value))
    ? (value as SiteStudioDesignTokens["density"])
    : "balanced";
}

function heroLayout(value: unknown): SiteStudioDesignTokens["heroLayout"] {
  return ["editorial", "split", "image-first"].includes(String(value))
    ? (value as SiteStudioDesignTokens["heroLayout"])
    : "split";
}

function templateById(templateId: string) {
  return templates.find((template) => template.id === templateId) || templates[2];
}

function restaurantCategory(category: string) {
  return /restaurant|cafe|café|bar|bistro|pizza|food|bakery|grill|kitchen|dining/i.test(
    category,
  );
}

function recommendedTemplate(business: Business) {
  return restaurantCategory(business.category) ? templates[0] : templates[2];
}

function templateSummaries(business: Business): SiteTemplateSummary[] {
  const recommended = recommendedTemplate(business).id;
  return templates.map((template) => ({
    id: template.id,
    name: template.name,
    vertical: template.vertical,
    description: template.description,
    capabilities: template.capabilities,
    tokens: template.tokens,
    recommended: template.id === recommended,
  }));
}

function defaultBrief(business: Business): SiteStudioBrief {
  return {
    primaryOffer: business.category,
    targetAudience: `People in ${business.city} looking for ${business.category.toLowerCase()}`,
    approvedFacts: [
      `${business.name} serves ${business.city}, ${business.country}`,
      business.address ? `Business address: ${business.address}` : "",
      business.phone ? `Business phone: ${business.phone}` : "",
    ].filter(Boolean),
    differentiators: [],
    openingHours: "",
    serviceAreas: [business.city],
    reservationUrl: "",
    primaryCta: business.phone ? `Call ${business.phone}` : "Contact the business",
    tone: restaurantCategory(business.category) ? "warm" : "trusted",
  };
}

function normalizeBrief(value: unknown, business: Business): SiteStudioBrief {
  const source = record(value);
  const fallback = defaultBrief(business);
  const toneValue = clean(source.tone, 20);
  return {
    primaryOffer: clean(source.primaryOffer, 180) || fallback.primaryOffer,
    targetAudience: clean(source.targetAudience, 240) || fallback.targetAudience,
    approvedFacts: cleanLines(source.approvedFacts, 16),
    differentiators: cleanLines(source.differentiators, 10),
    openingHours: clean(source.openingHours, 500),
    serviceAreas: cleanLines(source.serviceAreas, 15),
    reservationUrl: safeHttpUrl(source.reservationUrl),
    primaryCta: clean(source.primaryCta, 80) || fallback.primaryCta,
    tone: ["warm", "premium", "modern", "trusted"].includes(toneValue)
      ? (toneValue as SiteStudioBrief["tone"])
      : fallback.tone,
  };
}

function normalizeTokens(value: unknown, fallback: SiteStudioDesignTokens) {
  const source = record(value);
  return {
    ink: hex(source.ink, fallback.ink),
    paper: hex(source.paper, fallback.paper),
    accent: hex(source.accent, fallback.accent),
    surface: hex(source.surface, fallback.surface),
    radius: radius(source.radius || fallback.radius),
    density: density(source.density || fallback.density),
    heroLayout: heroLayout(source.heroLayout || fallback.heroLayout),
    styleNotes: clean(source.styleNotes, 600) || fallback.styleNotes,
  } satisfies SiteStudioDesignTokens;
}

function safeHttpUrl(value: unknown) {
  const candidate = clean(value, 500);
  if (!candidate) return "";
  try {
    const parsed = new URL(candidate);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

async function workspaceBusiness(ownerEmail: string, businessId: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  const workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.ownerEmail, ownerEmail),
  });
  const business = await db.query.businesses.findFirst({
    where: eq(businesses.id, businessId),
  });
  if (!workspace || !business || business.workspaceId !== workspace.id) {
    throw new Error("Business not found in this workspace.");
  }
  return { workspace, business: business as Business };
}

async function studioLog(
  workspaceId: string,
  businessId: string,
  actor: string,
  action: string,
  detail: string,
) {
  await getDb().insert(activityEvents).values({
    id: id("evt"),
    workspaceId,
    businessId,
    actor,
    action,
    detail,
  });
}

async function ensureProfile(
  workspaceId: string,
  business: Business,
  actor = "Growth OS",
) {
  const db = getDb();
  let profile = await db.query.siteStudioProfiles.findFirst({
    where: eq(siteStudioProfiles.businessId, business.id),
  });
  if (!profile) {
    const template = recommendedTemplate(business);
    const timestamp = now();
    const profileId = id("site_profile");
    await db.insert(siteStudioProfiles).values({
      id: profileId,
      workspaceId,
      businessId: business.id,
      templateId: template.id,
      language: "en",
      briefJson: JSON.stringify(defaultBrief(business)),
      designTokensJson: JSON.stringify(template.tokens),
      useAi: true,
      factsConfirmed: false,
      status: "draft",
      updatedBy: actor,
      updatedAt: timestamp,
    });
    profile = await db.query.siteStudioProfiles.findFirst({
      where: eq(siteStudioProfiles.id, profileId),
    });
  }
  if (!profile) throw new Error("Website Studio profile could not be initialized.");
  return profile;
}

export async function getSiteStudioState(
  ownerEmail: string,
  businessId: string,
  actor = "Growth OS",
): Promise<SiteStudioState> {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  const profile = await ensureProfile(workspace.id, business, actor);
  const db = getDb();
  const [assets, menuItems] = await Promise.all([
    db
      .select()
      .from(siteStudioAssets)
      .where(
        and(
          eq(siteStudioAssets.businessId, business.id),
          eq(siteStudioAssets.status, "ready"),
        ),
      )
      .orderBy(desc(siteStudioAssets.createdAt)),
    db
      .select()
      .from(siteStudioMenuItems)
      .where(
        and(
          eq(siteStudioMenuItems.businessId, business.id),
          ne(siteStudioMenuItems.status, "superseded"),
        ),
      )
      .orderBy(siteStudioMenuItems.category, siteStudioMenuItems.name),
  ]);
  const template = templateById(profile.templateId);
  const mainAI = await primaryAIConnectionSummary(workspace.id);
  const mainAIConfigured =
    mainAI?.status === "connected" || Boolean(runtimeValue("OPENAI_API_KEY"));
  const visualAIConfigured = Boolean(runtimeValue("OPENAI_API_KEY"));
  return {
    profile: profile as SiteStudioState["profile"],
    brief: normalizeBrief(jsonRecord(profile.briefJson), business),
    designTokens: normalizeTokens(jsonRecord(profile.designTokensJson), template.tokens),
    assets: assets as SiteStudioAsset[],
    menuItems: menuItems as SiteStudioMenuItem[],
    templates: templateSummaries(business),
    mainAIConfigured,
    visualAIConfigured,
    openAIConfigured: mainAIConfigured,
  };
}

export async function saveSiteStudioProfile(
  ownerEmail: string,
  actor: string,
  businessId: string,
  input: {
    templateId?: unknown;
    language?: unknown;
    brief?: unknown;
    designTokens?: unknown;
    useAi?: unknown;
    factsConfirmed?: unknown;
  },
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  const existing = await ensureProfile(workspace.id, business, actor);
  const templateId = clean(input.templateId, 80) || existing.templateId;
  const template = templates.find((item) => item.id === templateId);
  if (!template) throw new Error("Choose a supported Website Studio template.");
  const language = ["en", "lt"].includes(clean(input.language, 5))
    ? clean(input.language, 5)
    : existing.language;
  const brief = normalizeBrief(input.brief, business);
  const designTokens = normalizeTokens(input.designTokens, template.tokens);
  const timestamp = now();
  await getDb()
    .update(siteStudioProfiles)
    .set({
      templateId,
      language,
      briefJson: JSON.stringify(brief),
      designTokensJson: JSON.stringify(designTokens),
      useAi: input.useAi === true,
      factsConfirmed: input.factsConfirmed === true,
      status: "draft",
      updatedBy: actor,
      updatedAt: timestamp,
    })
    .where(eq(siteStudioProfiles.id, existing.id));
  await studioLog(
    workspace.id,
    business.id,
    actor,
    "website-studio-profile-saved",
    `Saved ${template.name} business brief and design tokens; no website was published.`,
  );
  return getSiteStudioState(ownerEmail, businessId, actor);
}

const assetKinds = new Set([
  "hero",
  "gallery",
  "logo",
  "menu",
  "design-reference",
]);
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const fileTypes = new Set([...imageTypes, "application/pdf"]);

function safeFileName(value: string) {
  const name = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const dot = name.lastIndexOf(".");
  const extension = dot >= 0 ? name.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, "") : "";
  const stem = (dot >= 0 ? name.slice(0, dot) : name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "asset";
  return `${stem}${extension}`;
}

function defaultAltText(fileName: string, business: Business, kind: string) {
  const readable = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return clean(`${business.name} ${readable || kind}`, 180);
}

export async function uploadSiteStudioAssets(
  ownerEmail: string,
  actor: string,
  businessId: string,
  input: {
    kind: string;
    slot: string;
    rightsConfirmed: boolean;
    files: File[];
  },
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  if (!input.rightsConfirmed) {
    throw new Error("Confirm that you have permission to use every uploaded file.");
  }
  if (!assetKinds.has(input.kind)) throw new Error("Choose a valid website asset slot.");
  if (!input.files.length || input.files.length > 12) {
    throw new Error("Upload between one and twelve files at a time.");
  }
  if (!env.BUCKET) throw new Error("Website media storage is unavailable.");
  const timestamp = now();
  const rows: Array<typeof siteStudioAssets.$inferInsert> = [];
  for (const file of input.files) {
    if (!fileTypes.has(file.type)) {
      throw new Error(`${file.name}: use JPG, PNG, WebP or PDF.`);
    }
    if (file.type === "application/pdf" && !["menu", "design-reference"].includes(input.kind)) {
      throw new Error(`${file.name}: PDFs are accepted only for menu or design references.`);
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new Error(`${file.name}: each file must be smaller than 10 MB.`);
    }
    const assetId = id("site_asset");
    const fileName = safeFileName(file.name);
    const artifactKey = `site-studio/${workspace.id}/${business.id}/${assetId}/${fileName}`;
    await env.BUCKET.put(artifactKey, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type },
      customMetadata: {
        businessId: business.id,
        rightsConfirmedBy: actor.slice(0, 200),
      },
    });
    rows.push({
      id: assetId,
      workspaceId: workspace.id,
      businessId: business.id,
      kind: input.kind,
      slot: clean(input.slot, 80) || input.kind,
      fileName,
      contentType: file.type,
      sizeBytes: file.size,
      artifactKey,
      altText: file.type.startsWith("image/")
        ? defaultAltText(fileName, business, input.kind)
        : `${business.name} ${input.kind} document`,
      status: "ready",
      rightsConfirmedBy: actor,
      rightsConfirmedAt: timestamp,
      updatedAt: timestamp,
    });
  }
  await getDb().insert(siteStudioAssets).values(rows);
  await studioLog(
    workspace.id,
    business.id,
    actor,
    "website-studio-assets-uploaded",
    `Stored ${rows.length} rights-confirmed website asset${rows.length === 1 ? "" : "s"}; no live release changed.`,
  );
  return getSiteStudioState(ownerEmail, businessId, actor);
}

export async function updateSiteStudioAsset(
  ownerEmail: string,
  actor: string,
  businessId: string,
  assetId: string,
  input: { altText?: unknown; slot?: unknown },
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  const asset = await getDb().query.siteStudioAssets.findFirst({
    where: eq(siteStudioAssets.id, assetId),
  });
  if (!asset || asset.businessId !== business.id || asset.status !== "ready") {
    throw new Error("Website asset not found in this dossier.");
  }
  const altText = clean(input.altText, 220);
  if (asset.contentType.startsWith("image/") && !altText) {
    throw new Error("Add useful alternative text for this image.");
  }
  await getDb()
    .update(siteStudioAssets)
    .set({
      altText: altText || asset.altText,
      slot: clean(input.slot, 80) || asset.slot,
      updatedAt: now(),
    })
    .where(eq(siteStudioAssets.id, asset.id));
  await studioLog(
    workspace.id,
    business.id,
    actor,
    "website-studio-asset-updated",
    `Updated the ${asset.kind} asset placement and accessible text.`,
  );
  return getSiteStudioState(ownerEmail, businessId, actor);
}

export async function deleteSiteStudioAsset(
  ownerEmail: string,
  actor: string,
  businessId: string,
  assetId: string,
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  const asset = await getDb().query.siteStudioAssets.findFirst({
    where: eq(siteStudioAssets.id, assetId),
  });
  if (!asset || asset.businessId !== business.id || asset.status !== "ready") {
    throw new Error("Website asset not found in this dossier.");
  }
  if (env.BUCKET) await env.BUCKET.delete(asset.artifactKey);
  await getDb()
    .update(siteStudioAssets)
    .set({ status: "deleted", updatedAt: now() })
    .where(eq(siteStudioAssets.id, asset.id));
  await studioLog(
    workspace.id,
    business.id,
    actor,
    "website-studio-asset-removed",
    `Removed the source ${asset.kind} asset. Existing immutable website revisions remain intact.`,
  );
  return getSiteStudioState(ownerEmail, businessId, actor);
}

export async function getSiteStudioAssetFile(
  ownerEmail: string,
  businessId: string,
  assetId: string,
) {
  const { business } = await workspaceBusiness(ownerEmail, businessId);
  const asset = await getDb().query.siteStudioAssets.findFirst({
    where: eq(siteStudioAssets.id, assetId),
  });
  if (!asset || asset.businessId !== business.id || asset.status !== "ready") {
    return null;
  }
  if (!env.BUCKET) return null;
  const object = await env.BUCKET.get(asset.artifactKey);
  if (!object) return null;
  return {
    body: await object.arrayBuffer(),
    contentType: asset.contentType,
    fileName: asset.fileName,
  };
}

function parseMenuLines(rawText: string) {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 120)
    .map((line) => {
      const [category, name, description, price] = line
        .split("|")
        .map((part) => clean(part, 300));
      return {
        category: category || "Menu",
        name: name || category,
        description: name ? description : "",
        price: name ? price : description,
        dietary: [] as string[],
      };
    })
    .filter((item) => item.name);
}

async function replaceMenuDraft(
  workspaceId: string,
  businessId: string,
  actor: string,
  items: Array<{
    category: string;
    name: string;
    description: string;
    price: string;
    dietary: string[];
  }>,
  source: "manual" | "openai-vision",
  sourceAssetId: string | null,
) {
  if (!items.length) throw new Error("Add at least one readable menu item.");
  const db = getDb();
  const timestamp = now();
  await db
    .update(siteStudioMenuItems)
    .set({ status: "superseded", updatedAt: timestamp })
    .where(
      and(
        eq(siteStudioMenuItems.businessId, businessId),
        ne(siteStudioMenuItems.status, "superseded"),
      ),
    );
  await db.insert(siteStudioMenuItems).values(
    items.slice(0, 120).map((item) => ({
      id: id("menu_item"),
      workspaceId,
      businessId,
      sourceAssetId,
      category: clean(item.category, 120) || "Menu",
      name: clean(item.name, 180),
      description: clean(item.description, 500),
      price: clean(item.price, 80),
      dietaryJson: JSON.stringify(cleanLines(item.dietary, 10)),
      source,
      status: "draft",
      approvedBy: "",
      approvedAt: null,
      updatedAt: timestamp,
    })),
  );
  await studioLog(
    workspaceId,
    businessId,
    actor,
    "website-studio-menu-drafted",
    `Stored ${items.length} ${source === "manual" ? "manually entered" : "AI-extracted"} menu items as an unapproved draft.`,
  );
}

export async function saveSiteStudioMenu(
  ownerEmail: string,
  actor: string,
  businessId: string,
  rawText: string,
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  await replaceMenuDraft(
    workspace.id,
    business.id,
    actor,
    parseMenuLines(rawText),
    "manual",
    null,
  );
  return getSiteStudioState(ownerEmail, businessId, actor);
}

export async function approveSiteStudioMenu(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  const draft = await getDb()
    .select()
    .from(siteStudioMenuItems)
    .where(
      and(
        eq(siteStudioMenuItems.businessId, business.id),
        eq(siteStudioMenuItems.status, "draft"),
      ),
    );
  if (!draft.length) throw new Error("Save or extract a menu draft first.");
  const timestamp = now();
  await getDb()
    .update(siteStudioMenuItems)
    .set({ status: "approved", approvedBy: actor, approvedAt: timestamp, updatedAt: timestamp })
    .where(
      and(
        eq(siteStudioMenuItems.businessId, business.id),
        eq(siteStudioMenuItems.status, "draft"),
      ),
    );
  await studioLog(
    workspace.id,
    business.id,
    actor,
    "website-studio-menu-approved",
    `Approved ${draft.length} exact menu items for future website revisions.`,
  );
  return getSiteStudioState(ownerEmail, businessId, actor);
}

function base64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function responseText(payload: Record<string, unknown>) {
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    const content = Array.isArray(record(item).content) ? record(item).content as unknown[] : [];
    for (const part of content) {
      if (typeof record(part).text === "string") return String(record(part).text);
    }
  }
  return "";
}

async function safetyIdentifier(ownerEmail: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(ownerEmail.toLowerCase()),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 64);
}

async function structuredOpenAI(input: {
  ownerEmail: string;
  instruction: string;
  prompt: string;
  schemaName: string;
  schema: Record<string, unknown>;
  asset?: { bytes: Uint8Array; contentType: string; fileName: string };
}) {
  const apiKey = runtimeValue("OPENAI_API_KEY");
  if (!apiKey) throw new Error("Connect OPENAI_API_KEY to use visual extraction.");
  const model = runtimeValue("OPENAI_MODEL") || "gpt-5.6";
  const content: Array<Record<string, unknown>> = [
    { type: "input_text", text: input.prompt },
  ];
  if (input.asset) {
    const data = `data:${input.asset.contentType};base64,${base64(input.asset.bytes)}`;
    content.push(
      input.asset.contentType === "application/pdf"
        ? {
            type: "input_file",
            filename: input.asset.fileName,
            file_data: data,
          }
        : { type: "input_image", image_url: data, detail: "high" },
    );
  }
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      store: false,
      safety_identifier: await safetyIdentifier(input.ownerEmail),
      max_output_tokens: 8_000,
      input: [
        { role: "system", content: input.instruction },
        { role: "user", content },
      ],
      text: {
        format: {
          type: "json_schema",
          name: input.schemaName,
          strict: true,
          schema: input.schema,
        },
      },
    }),
  });
  const payload = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(
      clean(record(payload.error).message, 500) ||
        `OpenAI returned HTTP ${response.status}.`,
    );
  }
  const output = responseText(payload);
  if (!output) throw new Error("OpenAI returned no structured result.");
  try {
    return { value: JSON.parse(output) as unknown, model };
  } catch {
    throw new Error("OpenAI returned unreadable structured data.");
  }
}

const menuSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      minItems: 1,
      maxItems: 120,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category", "name", "description", "price", "dietary"],
        properties: {
          category: { type: "string" },
          name: { type: "string" },
          description: { type: "string" },
          price: { type: "string" },
          dietary: { type: "array", items: { type: "string" }, maxItems: 10 },
        },
      },
    },
  },
};

const designSchema = {
  type: "object",
  additionalProperties: false,
  required: ["ink", "paper", "accent", "surface", "radius", "density", "heroLayout", "styleNotes"],
  properties: {
    ink: { type: "string" },
    paper: { type: "string" },
    accent: { type: "string" },
    surface: { type: "string" },
    radius: { type: "string", enum: ["soft", "rounded", "sharp"] },
    density: { type: "string", enum: ["airy", "balanced", "compact"] },
    heroLayout: { type: "string", enum: ["editorial", "split", "image-first"] },
    styleNotes: { type: "string" },
  },
};

export async function analyzeSiteStudioAsset(
  ownerEmail: string,
  actor: string,
  businessId: string,
  assetId: string,
) {
  const { workspace, business } = await workspaceBusiness(ownerEmail, businessId);
  const asset = await getDb().query.siteStudioAssets.findFirst({
    where: eq(siteStudioAssets.id, assetId),
  });
  if (!asset || asset.businessId !== business.id || asset.status !== "ready") {
    throw new Error("Website asset not found in this dossier.");
  }
  if (!["menu", "design-reference"].includes(asset.kind)) {
    throw new Error("AI reading is available only for menu and design-reference files.");
  }
  if (!env.BUCKET) throw new Error("Website media storage is unavailable.");
  const object = await env.BUCKET.get(asset.artifactKey);
  if (!object) throw new Error("The uploaded source file is unavailable.");
  const bytes = new Uint8Array(await object.arrayBuffer());
  const result = await structuredOpenAI({
    ownerEmail,
    instruction:
      asset.kind === "menu"
        ? "Read only the visible menu. Preserve names, categories, descriptions, prices and dietary labels exactly. Do not correct, translate, infer or invent missing values. Use empty strings for unreadable optional fields. The output is an unapproved draft."
        : "Analyze this design reference only as a visual direction for an existing safe template. Return a usable color system and constrained layout tokens. Do not reproduce logos, copyrighted text, people, products or the uploaded image itself. Ensure every color is a six-digit hexadecimal value with good text contrast.",
    prompt:
      asset.kind === "menu"
        ? `Extract the visible menu for ${business.name}.`
        : `Map this visual direction to the Growth OS template token system for ${business.name}.`,
    schemaName:
      asset.kind === "menu" ? "growth_os_menu_draft" : "growth_os_design_tokens",
    schema: asset.kind === "menu" ? menuSchema : designSchema,
    asset: { bytes, contentType: asset.contentType, fileName: asset.fileName },
  });
  if (asset.kind === "menu") {
    const parsed = record(result.value);
    const items = Array.isArray(parsed.items)
      ? parsed.items.map((item) => {
          const row = record(item);
          return {
            category: clean(row.category, 120) || "Menu",
            name: clean(row.name, 180),
            description: clean(row.description, 500),
            price: clean(row.price, 80),
            dietary: cleanLines(row.dietary, 10),
          };
        }).filter((item) => item.name)
      : [];
    await replaceMenuDraft(
      workspace.id,
      business.id,
      actor,
      items,
      "openai-vision",
      asset.id,
    );
  } else {
    const profile = await ensureProfile(workspace.id, business, actor);
    const template = templateById(profile.templateId);
    const tokens = normalizeTokens(result.value, template.tokens);
    await getDb()
      .update(siteStudioProfiles)
      .set({
        designTokensJson: JSON.stringify(tokens),
        status: "draft",
        updatedBy: actor,
        updatedAt: now(),
      })
      .where(eq(siteStudioProfiles.id, profile.id));
    await studioLog(
      workspace.id,
      business.id,
      actor,
      "website-studio-design-mapped",
      "Mapped a design reference to constrained template tokens; the source image was not added to the public site.",
    );
  }
  await getDb().insert(usageEvents).values({
    id: id("usage"),
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "provider",
    quantity: 1,
    unitCost: 0,
    totalCost: 0,
    source: `openai-site-studio:${result.model}`,
    referenceId: `${asset.id}:${asset.kind}`,
    metadataJson: JSON.stringify({ assetKind: asset.kind, stored: false }),
  }).onConflictDoNothing();
  return getSiteStudioState(ownerEmail, businessId, actor);
}

function localContent(
  business: Business,
  brief: SiteStudioBrief,
  template: TemplateDefinition,
  language: string,
): SiteStudioContent {
  const location = `${business.city}, ${business.country}`;
  const facts = brief.approvedFacts.length
    ? brief.approvedFacts
    : [`${business.name} serves ${location}.`];
  const offers = (brief.differentiators.length
    ? brief.differentiators
    : [
        `Clear information about ${brief.primaryOffer}`,
        `A direct contact path for people in ${business.city}`,
        "Business details presented without unsupported claims",
      ]).slice(0, 6);
  if (language === "lt") {
    return {
      language,
      hero: {
        eyebrow: `${business.category} · ${location}`,
        headline: `${business.name}: aiškus kelias iki kito veiksmo.`,
        description: `${business.name} teikia informaciją apie ${brief.primaryOffer.toLowerCase()} ir aptarnauja ${business.city}. Susisiekite, kad patvirtintumėte prieinamumą, kainas ir darbų apimtį.`,
        ctaLabel: brief.primaryCta,
      },
      offers: offers.map((item) => ({ title: item, description: `Patvirtinta verslo informacija, susijusi su ${item.toLowerCase()}.` })),
      proofPoints: facts,
      about: {
        title: `Apie ${business.name}`,
        body: `${business.name} pristatomas kaip ${business.category.toLowerCase()} verslas ${business.city}. Visa papildoma informacija turi būti patvirtinta prieš viešą publikavimą.`,
      },
      contact: {
        title: "Susisiekite tiesiogiai",
        body: `Kreipkitės į ${business.name}, kad patvirtintumėte paslaugas, laiką ir kitą sprendimui reikalingą informaciją.`,
      },
      faq: [
        { question: "Kur veikia šis verslas?", answer: `${business.name} aptarnauja ${business.city}, ${business.country}.` },
        { question: "Kaip patvirtinti kainą ar laiką?", answer: "Naudokite kontaktų puslapyje pateiktą tiesioginį susisiekimo būdą." },
        { question: "Ar rezultatai garantuojami?", answer: "Ne. Svetainė pateikia patvirtintus verslo faktus ir aiškų kitą veiksmą, bet negarantuoja pozicijų ar pardavimų." },
      ],
      servicePageTitle: template.vertical === "restaurant" ? "Pasiūlymai ir patirtys" : "Paslaugos",
      servicePageIntro: `Peržiūrėkite patvirtintą ${business.name} informaciją ir susisiekite dėl tikslaus pasiūlymo.`,
      menuPageTitle: "Meniu",
      menuPageIntro: "Meniu rodomas tik po savininko peržiūros ir patvirtinimo.",
      privacySummary: "Naudojama tik sutikimu pagrįsta pirmosios šalies analitika be reklaminio identifikatoriaus ir neapdoroto IP adreso saugojimo.",
      truthBoundary: "Sukurta tik iš verslo kortelės ir savininko patvirtintos informacijos; matavimo rezultatai ar pranašumo teiginiai nebuvo sukurti.",
    };
  }
  return {
    language: "en",
    hero: {
      eyebrow: `${business.category} · ${location}`,
      headline: `${business.name}, made easier to choose.`,
      description: `${business.name} provides information about ${brief.primaryOffer.toLowerCase()} for people in ${business.city}. Contact the business to confirm availability, pricing and exact scope.`,
      ctaLabel: brief.primaryCta,
    },
    offers: offers.map((item) => ({
      title: item,
      description: `Owner-supplied information connected to ${item.toLowerCase()}.`,
    })),
    proofPoints: facts,
    about: {
      title: `About ${business.name}`,
      body: `${business.name} is presented as ${business.category.toLowerCase()} in ${business.city}. Additional claims must be confirmed before public release.`,
    },
    contact: {
      title: "Talk directly with the business",
      body: `Contact ${business.name} to confirm services, timing, pricing and the most useful next step.`,
    },
    faq: [
      { question: "Where does the business operate?", answer: `${business.name} serves ${business.city}, ${business.country}.` },
      { question: "How can I confirm price or availability?", answer: "Use the direct contact path on the contact page." },
      { question: "Are outcomes guaranteed?", answer: "No. This website presents approved business information and a clear next action; it does not guarantee rankings or sales." },
    ],
    servicePageTitle: template.pageLabel,
    servicePageIntro: `Review the approved ${business.name} information and contact the business for an exact offer.`,
    menuPageTitle: "Menu",
    menuPageIntro: "Menu items appear only after the owner reviews and approves the extracted or entered data.",
    privacySummary: "Only consent-based first-party analytics are used, without an advertising identifier or storage of a raw IP address.",
    truthBoundary: "Generated only from the business record and owner-confirmed facts; no measured result or superiority claim was invented.",
  };
}

const contentSchema = {
  type: "object",
  additionalProperties: false,
  required: ["language", "hero", "offers", "proofPoints", "about", "contact", "faq", "servicePageTitle", "servicePageIntro", "menuPageTitle", "menuPageIntro", "privacySummary", "truthBoundary"],
  properties: {
    language: { type: "string" },
    hero: {
      type: "object",
      additionalProperties: false,
      required: ["eyebrow", "headline", "description", "ctaLabel"],
      properties: {
        eyebrow: { type: "string" }, headline: { type: "string" }, description: { type: "string" }, ctaLabel: { type: "string" },
      },
    },
    offers: {
      type: "array", minItems: 3, maxItems: 6,
      items: { type: "object", additionalProperties: false, required: ["title", "description"], properties: { title: { type: "string" }, description: { type: "string" } } },
    },
    proofPoints: { type: "array", maxItems: 16, items: { type: "string" } },
    about: { type: "object", additionalProperties: false, required: ["title", "body"], properties: { title: { type: "string" }, body: { type: "string" } } },
    contact: { type: "object", additionalProperties: false, required: ["title", "body"], properties: { title: { type: "string" }, body: { type: "string" } } },
    faq: { type: "array", minItems: 3, maxItems: 8, items: { type: "object", additionalProperties: false, required: ["question", "answer"], properties: { question: { type: "string" }, answer: { type: "string" } } } },
    servicePageTitle: { type: "string" }, servicePageIntro: { type: "string" }, menuPageTitle: { type: "string" }, menuPageIntro: { type: "string" }, privacySummary: { type: "string" }, truthBoundary: { type: "string" },
  },
};

function normalizedContent(value: unknown): SiteStudioContent | null {
  const source = record(value);
  const hero = record(source.hero);
  const about = record(source.about);
  const contact = record(source.contact);
  const offers = Array.isArray(source.offers)
    ? source.offers.map((item) => ({ title: clean(record(item).title, 180), description: clean(record(item).description, 700) })).filter((item) => item.title && item.description).slice(0, 6)
    : [];
  const faq = Array.isArray(source.faq)
    ? source.faq.map((item) => ({ question: clean(record(item).question, 220), answer: clean(record(item).answer, 700) })).filter((item) => item.question && item.answer).slice(0, 8)
    : [];
  if (
    !clean(hero.headline, 240) ||
    !clean(hero.description, 900) ||
    offers.length < 3 ||
    !clean(about.title, 180) ||
    !clean(about.body, 1_500) ||
    !clean(contact.title, 180) ||
    !clean(contact.body, 1_000) ||
    faq.length < 3
  ) return null;
  return {
    language: clean(source.language, 10) || "en",
    hero: {
      eyebrow: clean(hero.eyebrow, 180),
      headline: clean(hero.headline, 240),
      description: clean(hero.description, 900),
      ctaLabel: clean(hero.ctaLabel, 80),
    },
    offers,
    proofPoints: cleanLines(source.proofPoints, 16),
    about: { title: clean(about.title, 180), body: clean(about.body, 1_500) },
    contact: { title: clean(contact.title, 180), body: clean(contact.body, 1_000) },
    faq,
    servicePageTitle: clean(source.servicePageTitle, 180),
    servicePageIntro: clean(source.servicePageIntro, 900),
    menuPageTitle: clean(source.menuPageTitle, 180),
    menuPageIntro: clean(source.menuPageIntro, 900),
    privacySummary: clean(source.privacySummary, 1_000),
    truthBoundary: clean(source.truthBoundary, 1_000),
  };
}

async function openAIContent(input: {
  ownerEmail: string;
  business: Business;
  strategy: Strategy;
  brief: SiteStudioBrief;
  template: TemplateDefinition;
  language: string;
}) {
  const result = await structuredOpenAI({
    ownerEmail: input.ownerEmail,
    instruction:
      "You are the Website Studio production editor inside an evidence-led local growth system. Rewrite only the supplied business record, approved strategy and owner-confirmed brief into useful website slot copy. Never invent prices, opening hours, services, guarantees, rankings, traffic, reviews, awards, qualifications, availability, customer results, competitor claims, contact data or superiority. Keep unsupported desirable statements out of the copy. Use plain reader-first language and the requested language. The output fills an existing safe template; do not return HTML, CSS, JavaScript or image URLs.",
    prompt: `Fill the Website Studio content contract from this evidence JSON:\n${JSON.stringify({
      business: input.business,
      approvedStrategy: {
        headline: input.strategy.headline,
        positioning: input.strategy.positioning,
        approvedAt: input.strategy.approvedAt,
      },
      ownerConfirmedBrief: input.brief,
      template: {
        id: input.template.id,
        vertical: input.template.vertical,
        capabilities: input.template.capabilities,
      },
      requestedLanguage: input.language,
      hardRules: [
        "No ranking or revenue guarantee",
        "No claim outside the supplied JSON",
        "Prices and hours may appear only when supplied",
        "Contact details must come only from the business record",
      ],
    })}`,
    schemaName: "growth_os_website_content",
    schema: contentSchema,
  });
  const content = normalizedContent(result.value);
  if (!content) throw new Error("OpenAI returned an incomplete website content contract.");
  return { content, model: result.model };
}

async function primaryAIContent(input: {
  business: Business;
  strategy: Strategy;
  brief: SiteStudioBrief;
  template: TemplateDefinition;
  language: string;
  connection: NonNullable<Awaited<ReturnType<typeof resolvePrimaryAIConnection>>>;
}) {
  const instruction =
    "You are the Website Studio production editor inside an evidence-led local growth system. Rewrite only the supplied business record, approved strategy and owner-confirmed brief into useful website slot copy. Never invent prices, opening hours, services, guarantees, rankings, traffic, reviews, awards, qualifications, availability, customer results, competitor claims, contact data or superiority. Keep unsupported desirable statements out of the copy. Use plain reader-first language and the requested language. The output fills an existing safe template; do not return HTML, CSS, JavaScript or image URLs. Return one JSON object only, without markdown fences.";
  const evidence = {
    business: input.business,
    approvedStrategy: {
      headline: input.strategy.headline,
      positioning: input.strategy.positioning,
      approvedAt: input.strategy.approvedAt,
    },
    ownerConfirmedBrief: input.brief,
    template: {
      id: input.template.id,
      vertical: input.template.vertical,
      capabilities: input.template.capabilities,
    },
    requestedLanguage: input.language,
    hardRules: [
      "No ranking or revenue guarantee",
      "No claim outside the supplied JSON",
      "Prices and hours may appear only when supplied",
      "Contact details must come only from the business record",
    ],
  };
  const text = await runPrimaryAIText(
    input.connection,
    instruction,
    [
      `Fill the Website Studio content contract from this evidence JSON:\n${JSON.stringify(evidence)}`,
      "The response must satisfy this JSON Schema exactly:",
      JSON.stringify(contentSchema),
    ].join("\n\n"),
    8_000,
  );
  const normalized = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const candidate = normalized.slice(
    Math.max(0, normalized.indexOf("{")),
    normalized.lastIndexOf("}") + 1,
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate || normalized);
  } catch {
    throw new Error(`${input.connection.providerLabel} returned an unreadable website content contract.`);
  }
  const content = normalizedContent(parsed);
  if (!content) {
    throw new Error(`${input.connection.providerLabel} returned an incomplete website content contract.`);
  }
  return { content, model: input.connection.model };
}

function extensionFor(asset: SiteStudioAsset) {
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
  };
  return map[asset.contentType] || "";
}

export async function prepareSiteStudioComposition(input: {
  ownerEmail: string;
  actor: string;
  business: Business;
  strategy: Strategy;
  externalContent?: unknown;
  externalProviderLabel?: string;
}): Promise<SiteStudioComposition> {
  const state = await getSiteStudioState(
    input.ownerEmail,
    input.business.id,
    input.actor,
  );
  if (!state.profile.factsConfirmed) {
    throw new Error(
      "Confirm the Website Studio business facts and media rights before generating a revision.",
    );
  }
  const template = templateById(state.profile.templateId);
  let generator: SiteStudioComposition["generator"] = "local-template";
  let model = "Growth OS structured template engine";
  let content: SiteStudioContent;
  if (input.externalContent !== undefined) {
    const validated = normalizedContent(input.externalContent);
    if (!validated) throw new Error("The external AI adapter returned an invalid website content contract.");
    content = validated;
    generator = "external-adapter";
    model = clean(input.externalProviderLabel, 120) || "External structured adapter";
  } else if (state.profile.useAi) {
    const [primaryConnection, primarySummary] = await Promise.all([
      resolvePrimaryAIConnection(input.business.workspaceId),
      primaryAIConnectionSummary(input.business.workspaceId),
    ]);
    if (primarySummary && !primaryConnection) {
      throw new Error(
        "Verify the saved main AI connection in Controls before generating AI website copy.",
      );
    }
    if (primaryConnection) {
      const generated = await primaryAIContent({
        business: input.business,
        strategy: input.strategy,
        brief: state.brief,
        template,
        language: state.profile.language,
        connection: primaryConnection,
      });
      content = generated.content;
      generator = "primary-ai";
      model = `${primaryConnection.providerLabel} · ${generated.model}`;
    } else if (runtimeValue("OPENAI_API_KEY")) {
      const generated = await openAIContent({
        ownerEmail: input.ownerEmail,
        business: input.business,
        strategy: input.strategy,
        brief: state.brief,
        template,
        language: state.profile.language,
      });
      content = generated.content;
      generator = "openai";
      model = generated.model;
    } else {
      content = localContent(
        input.business,
        state.brief,
        template,
        state.profile.language,
      );
    }
  } else {
    content = localContent(
      input.business,
      state.brief,
      template,
      state.profile.language,
    );
  }
  const assets = state.assets
    .filter((asset) => asset.kind !== "design-reference")
    .map((asset) => ({
      ...asset,
      publishPath: `assets/${asset.id}${extensionFor(asset)}`,
    }));
  const missingAlt = assets.filter(
    (asset) => asset.contentType.startsWith("image/") && !asset.altText.trim(),
  );
  if (missingAlt.length) {
    throw new Error("Add alternative text to every website image before generation.");
  }
  return {
    profile: state.profile,
    template,
    brief: state.brief,
    designTokens: state.designTokens,
    content,
    assets,
    menuItems: state.menuItems.filter((item) => item.status === "approved"),
    generator,
    model,
  };
}

export function publicTemplateDefinition(templateId: string) {
  return templateById(templateId);
}
