"use client";

import { useEffect, useState, type DragEvent } from "react";
import Image from "next/image";
import type {
  Business,
  ProductAction,
  SiteStudioAsset,
  SiteStudioBrief,
  SiteStudioDesignTokens,
  SiteStudioState,
} from "@/lib/types";

type AssetKind = SiteStudioAsset["kind"];

type Props = {
  business: Business;
  strategyApproved: boolean;
  latestRevision: number | null;
  generate: (action: ProductAction) => void | Promise<void>;
  busy: string;
};

const assetLabels: Record<AssetKind, { title: string; copy: string; accept: string }> = {
  hero: {
    title: "Hero image",
    copy: "The primary real-business image for the home page.",
    accept: "image/jpeg,image/png,image/webp",
  },
  gallery: {
    title: "Gallery",
    copy: "Drop up to twelve location, team, product or service photos.",
    accept: "image/jpeg,image/png,image/webp",
  },
  logo: {
    title: "Logo",
    copy: "PNG, JPG or WebP. Transparent PNG works best.",
    accept: "image/jpeg,image/png,image/webp",
  },
  menu: {
    title: "Menu source",
    copy: "Upload a menu image or PDF. AI extraction always remains a draft.",
    accept: "image/jpeg,image/png,image/webp,application/pdf",
  },
  "design-reference": {
    title: "Design direction",
    copy: "A screenshot or PDF can guide safe colors and layout tokens; it is never published.",
    accept: "image/jpeg,image/png,image/webp,application/pdf",
  },
};

function lines(value: string[]) {
  return value.join("\n");
}

function menuLines(state: SiteStudioState) {
  return state.menuItems
    .map((item) =>
      [item.category, item.name, item.description, item.price].join(" | "),
    )
    .join("\n");
}

function DropZone({
  kind,
  disabled,
  onFiles,
}: {
  kind: AssetKind;
  disabled: boolean;
  onFiles: (kind: AssetKind, files: File[]) => void;
}) {
  const label = assetLabels[kind];
  const drop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    if (!disabled) onFiles(kind, Array.from(event.dataTransfer.files));
  };
  return (
    <label
      className={`studio-dropzone ${disabled ? "disabled" : ""}`}
      onDragOver={(event) => event.preventDefault()}
      onDrop={drop}
    >
      <input
        type="file"
        accept={label.accept}
        multiple={kind === "gallery"}
        disabled={disabled}
        onChange={(event) => {
          onFiles(kind, Array.from(event.target.files || []));
          event.currentTarget.value = "";
        }}
      />
      <span>＋</span>
      <strong>{label.title}</strong>
      <small>{label.copy}</small>
      <i>Drop files or choose from device</i>
    </label>
  );
}

export function WebsiteStudio({
  business,
  strategyApproved,
  latestRevision,
  generate,
  busy,
}: Props) {
  const [state, setState] = useState<SiteStudioState | null>(null);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [menuText, setMenuText] = useState("");

  const hydrate = (next: SiteStudioState, updateMenu = false) => {
    setState(next);
    if (updateMenu) setMenuText(menuLines(next));
  };

  useEffect(() => {
    let live = true;
    fetch(`/api/site-studio?businessId=${encodeURIComponent(business.id)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = (await response.json()) as SiteStudioState & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Website Studio failed.");
        if (live) {
          setState(payload);
          setMenuText(menuLines(payload));
        }
      })
      .catch((cause) => live && setError(cause instanceof Error ? cause.message : "Website Studio failed."));
    return () => {
      live = false;
    };
  }, [business.id]);

  const patchBrief = (patch: Partial<SiteStudioBrief>) =>
    setState((current) =>
      current ? { ...current, brief: { ...current.brief, ...patch } } : current,
    );
  const patchTokens = (patch: Partial<SiteStudioDesignTokens>) =>
    setState((current) =>
      current
        ? { ...current, designTokens: { ...current.designTokens, ...patch } }
        : current,
    );
  const patchProfile = (patch: Partial<SiteStudioState["profile"]>) =>
    setState((current) =>
      current ? { ...current, profile: { ...current.profile, ...patch } } : current,
    );

  const sendJson = async (
    url: string,
    method: string,
    payload: Record<string, unknown>,
  ) => {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json()) as SiteStudioState & { error?: string };
    if (!response.ok) throw new Error(body.error || "Website Studio action failed.");
    return body;
  };

  const save = async () => {
    if (!state) throw new Error("Website Studio is still loading.");
    const next = await sendJson("/api/site-studio", "PUT", {
      businessId: business.id,
      templateId: state.profile.templateId,
      language: state.profile.language,
      brief: state.brief,
      designTokens: state.designTokens,
      useAi: state.profile.useAi,
      factsConfirmed: state.profile.factsConfirmed,
    });
    hydrate(next);
    return next;
  };

  const run = async (label: string, task: () => Promise<void>) => {
    setWorking(label);
    setError("");
    setMessage("");
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Website Studio action failed.");
    } finally {
      setWorking("");
    }
  };

  const upload = (kind: AssetKind, files: File[]) => {
    if (!files.length) return;
    void run(`upload:${kind}`, async () => {
      if (!rightsConfirmed) {
        throw new Error("Confirm that you have permission to use the uploaded files.");
      }
      const form = new FormData();
      form.set("businessId", business.id);
      form.set("kind", kind);
      form.set("slot", kind);
      form.set("rightsConfirmed", "true");
      files.forEach((file) => form.append("files", file));
      const response = await fetch("/api/site-studio/assets", {
        method: "POST",
        body: form,
      });
      const body = (await response.json()) as SiteStudioState & { error?: string };
      if (!response.ok) throw new Error(body.error || "Upload failed.");
      hydrate(body);
      setMessage(`${files.length} file${files.length === 1 ? "" : "s"} stored privately.`);
    });
  };

  const updateAsset = (asset: SiteStudioAsset, altText: string) =>
    run(`asset:${asset.id}`, async () => {
      hydrate(
        await sendJson("/api/site-studio/assets", "PATCH", {
          businessId: business.id,
          assetId: asset.id,
          action: "update",
          altText,
          slot: asset.slot,
        }),
      );
      setMessage("Asset text saved for the next immutable revision.");
    });

  const analyzeAsset = (asset: SiteStudioAsset) =>
    run(`analyze:${asset.id}`, async () => {
      const next = await sendJson("/api/site-studio/assets", "PATCH", {
        businessId: business.id,
        assetId: asset.id,
        action: "analyze",
      });
      hydrate(next, asset.kind === "menu");
      setMessage(
        asset.kind === "menu"
          ? "Menu extracted as a draft. Check every line, then approve it manually."
          : "Reference mapped to safe template tokens; the source itself remains private.",
      );
    });

  const removeAsset = (asset: SiteStudioAsset) =>
    run(`remove:${asset.id}`, async () => {
      hydrate(
        await sendJson("/api/site-studio/assets", "DELETE", {
          businessId: business.id,
          assetId: asset.id,
        }),
      );
      setMessage("Source removed. Existing immutable revisions were not changed.");
    });

  const saveMenu = () =>
    run("menu:save", async () => {
      const next = await sendJson("/api/site-studio/menu", "PUT", {
        businessId: business.id,
        rawText: menuText,
      });
      hydrate(next, true);
      setMessage("Menu stored as an unapproved draft.");
    });

  const approveMenu = () =>
    run("menu:approve", async () => {
      const next = await sendJson("/api/site-studio/menu", "PATCH", {
        businessId: business.id,
      });
      hydrate(next, true);
      setMessage("Exact menu items approved for future website revisions.");
    });

  const generateRevision = () =>
    run("generate", async () => {
      const saved = await save();
      if (!saved.profile.factsConfirmed) {
        throw new Error("Confirm the supplied business facts before generation.");
      }
      await generate("generate-site");
      setMessage("New private revision generated. Review it before preparing a release.");
    });

  if (!state) {
    return (
      <section className="site-studio loading">
        <p>{error || "Loading Website Studio…"}</p>
      </section>
    );
  }

  const restaurant = state.templates.find(
    (item) => item.id === state.profile.templateId,
  )?.vertical === "restaurant";
  const draftMenu = state.menuItems.filter((item) => item.status === "draft");
  const approvedMenu = state.menuItems.filter((item) => item.status === "approved");
  const locked = Boolean(working || busy);

  return (
    <section className="site-studio" aria-label="AI Website Studio">
      <header className="studio-heading">
        <div>
          <p className="eyebrow">Website Studio · structured generation</p>
          <h2>Turn approved business facts into a complete website.</h2>
          <p>
            Choose a vertical template, add exact details and drop real media. AI may
            fill validated content slots, but it never edits executable template code.
          </p>
        </div>
        <div className="studio-status">
          <span>{state.mainAIConfigured ? "Main AI connected" : "No-key local engine"}</span>
          <strong>{latestRevision ? `Latest revision ${latestRevision}` : "No revision yet"}</strong>
        </div>
      </header>

      <div className="studio-template-grid">
        {state.templates.map((template) => (
          <button
            type="button"
            key={template.id}
            className={template.id === state.profile.templateId ? "selected" : ""}
            onClick={() => {
              patchProfile({ templateId: template.id });
              patchTokens(template.tokens);
            }}
          >
            <span>{template.vertical.replace("-", " ")}{template.recommended ? " · recommended" : ""}</span>
            <strong>{template.name}</strong>
            <p>{template.description}</p>
            <small>{template.capabilities.join(" · ")}</small>
          </button>
        ))}
      </div>

      <div className="studio-workbench">
        <div className="studio-form-card">
          <header><span>1</span><div><h3>Business brief</h3><p>Only confirmed facts can enter generated copy.</p></div></header>
          <div className="studio-form-grid">
            <label>Primary offer<input value={state.brief.primaryOffer} onChange={(event) => patchBrief({ primaryOffer: event.target.value })} /></label>
            <label>Target audience<input value={state.brief.targetAudience} onChange={(event) => patchBrief({ targetAudience: event.target.value })} /></label>
            <label className="wide">Approved facts<textarea value={lines(state.brief.approvedFacts)} onChange={(event) => patchBrief({ approvedFacts: event.target.value.split("\n") })} placeholder="One exact fact per line" /></label>
            <label className="wide">Real differentiators<textarea value={lines(state.brief.differentiators)} onChange={(event) => patchBrief({ differentiators: event.target.value.split("\n") })} placeholder="No rankings, awards or metrics unless verified" /></label>
            <label>Opening hours<input value={state.brief.openingHours} onChange={(event) => patchBrief({ openingHours: event.target.value })} /></label>
            <label>Service areas<input value={state.brief.serviceAreas.join(", ")} onChange={(event) => patchBrief({ serviceAreas: event.target.value.split(",") })} /></label>
            <label>{restaurant ? "Reservation URL" : "Booking URL"}<input type="url" value={state.brief.reservationUrl} onChange={(event) => patchBrief({ reservationUrl: event.target.value })} placeholder="https://…" /></label>
            <label>Primary action<input value={state.brief.primaryCta} onChange={(event) => patchBrief({ primaryCta: event.target.value })} /></label>
            <label>Language<select value={state.profile.language} onChange={(event) => patchProfile({ language: event.target.value })}><option value="en">English</option><option value="lt">Lithuanian</option></select></label>
            <label>Tone<select value={state.brief.tone} onChange={(event) => patchBrief({ tone: event.target.value as SiteStudioBrief["tone"] })}><option value="warm">Warm</option><option value="premium">Premium</option><option value="modern">Modern</option><option value="trusted">Trusted</option></select></label>
          </div>
          <div className="studio-identity">
            <span>Locked dossier identity</span>
            <strong>{business.name}</strong>
            <small>{business.category} · {business.address || `${business.city}, ${business.country}`} · {business.phone || "No phone supplied"}</small>
          </div>
        </div>

        <div className="studio-form-card">
          <header><span>2</span><div><h3>Template direction</h3><p>Safe tokens keep every model inside the approved design system.</p></div></header>
          <div className="studio-color-grid">
            {(["ink", "paper", "accent", "surface"] as const).map((token) => (
              <label key={token}>{token}<span><input type="color" value={state.designTokens[token]} onChange={(event) => patchTokens({ [token]: event.target.value })} /><input value={state.designTokens[token]} onChange={(event) => patchTokens({ [token]: event.target.value })} /></span></label>
            ))}
          </div>
          <div className="studio-form-grid compact">
            <label>Corner style<select value={state.designTokens.radius} onChange={(event) => patchTokens({ radius: event.target.value as SiteStudioDesignTokens["radius"] })}><option value="soft">Soft</option><option value="rounded">Rounded</option><option value="sharp">Sharp</option></select></label>
            <label>Density<select value={state.designTokens.density} onChange={(event) => patchTokens({ density: event.target.value as SiteStudioDesignTokens["density"] })}><option value="airy">Airy</option><option value="balanced">Balanced</option><option value="compact">Compact</option></select></label>
            <label>Hero layout<select value={state.designTokens.heroLayout} onChange={(event) => patchTokens({ heroLayout: event.target.value as SiteStudioDesignTokens["heroLayout"] })}><option value="editorial">Editorial</option><option value="split">Split</option><option value="image-first">Image first</option></select></label>
            <label className="wide">Style notes<textarea value={state.designTokens.styleNotes} onChange={(event) => patchTokens({ styleNotes: event.target.value })} /></label>
          </div>
        </div>
      </div>

      <div className="studio-media-card">
        <header><span>3</span><div><h3>Drag-and-drop content</h3><p>Private sources stay in durable storage. Only rights-confirmed publishable media is copied into a revision.</p></div></header>
        <label className="studio-rights"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>I own these files or have permission to use them on this business website.</span></label>
        <div className="studio-drop-grid">
          {(["hero", "gallery", "logo", ...(restaurant ? ["menu" as const] : []), "design-reference"] as AssetKind[]).map((kind) => <DropZone key={kind} kind={kind} disabled={locked} onFiles={upload} />)}
        </div>
        {state.assets.length > 0 && (
          <div className="studio-asset-list">
            {state.assets.map((asset) => {
              const url = `/api/site-studio/assets/${asset.id}?businessId=${encodeURIComponent(business.id)}`;
              return (
                <article key={asset.id}>
                  <div className="studio-asset-preview">{asset.contentType.startsWith("image/") ? <Image src={url} alt="" width={144} height={130} unoptimized /> : <a href={url} target="_blank" rel="noreferrer">PDF</a>}</div>
                  <div><span>{asset.kind.replace("-", " ")}</span><strong>{asset.fileName}</strong><small>{Math.ceil(asset.sizeBytes / 1024).toLocaleString()} KB · permission recorded</small>{asset.contentType.startsWith("image/") && <label>Alternative text<input defaultValue={asset.altText} onBlur={(event) => void updateAsset(asset, event.currentTarget.value)} /></label>}</div>
                  <aside>{["menu", "design-reference"].includes(asset.kind) && <button className="button secondary small" disabled={!state.visualAIConfigured || locked} onClick={() => void analyzeAsset(asset)} title={!state.visualAIConfigured ? "Visual file extraction currently requires the deployment OpenAI vision adapter." : undefined}>AI read</button>}<button className="button ghost small" disabled={locked} onClick={() => void removeAsset(asset)}>Remove</button></aside>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {restaurant && (
        <div className="studio-menu-card">
          <header><span>4</span><div><h3>Structured menu</h3><p>Enter exact lines manually or review an AI-extracted draft. AI never approves prices.</p></div><i>{approvedMenu.length ? `${approvedMenu.length} approved` : draftMenu.length ? `${draftMenu.length} awaiting approval` : "No menu items"}</i></header>
          <textarea value={menuText} onChange={(event) => setMenuText(event.target.value)} placeholder="Category | Item name | Exact description | Price" />
          <div className="button-row"><button className="button secondary" disabled={locked} onClick={() => void saveMenu()}>Save as draft</button><button className="button primary" disabled={!draftMenu.length || locked} onClick={() => void approveMenu()}>Approve exact menu</button></div>
        </div>
      )}

      <div className="studio-generation-card">
        <div><p className="eyebrow">Final generation gate</p><h3>Save a structured draft, then review the immutable website.</h3><p>{state.mainAIConfigured ? "Your verified main AI can rewrite supplied facts into validated content slots." : "The deterministic local engine works now. Connect one main AI later for richer rewriting; no scraping API is required."}</p></div>
        <div className="studio-generation-controls">
          <label><input type="checkbox" checked={state.profile.useAi} onChange={(event) => patchProfile({ useAi: event.target.checked })} /><span>Use connected AI for text rewriting when available</span></label>
          <label className="confirm"><input type="checkbox" checked={state.profile.factsConfirmed} onChange={(event) => patchProfile({ factsConfirmed: event.target.checked })} /><span>I reviewed the business facts and want them used in the next private revision.</span></label>
          <div className="button-row"><button className="button secondary" disabled={locked} onClick={() => void run("save", async () => { await save(); setMessage("Website Studio draft saved."); })}>Save studio</button><button className="button primary" disabled={!strategyApproved || !state.profile.factsConfirmed || locked} onClick={() => void generateRevision()}>{working === "generate" || busy === "generate-site" ? "Generating…" : latestRevision ? "Generate new revision" : "Generate private website"}</button></div>
          {!strategyApproved && <small className="studio-blocker">Approve the business strategy before generating a website.</small>}
        </div>
      </div>
      {(error || message) && <div className={`studio-notice ${error ? "error" : "success"}`}>{error || message}</div>}
    </section>
  );
}
