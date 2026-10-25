"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type ManagedState = {
  version: string;
  business: { id: string; name: string; website: string };
  connection: { status: string; siteRoot: string; username: string; label: string; lastError: string } | null;
  currentAction: { id: string; actionType: string; objective: string; target: string; status: string; executionConnector: string; prepared: boolean; implementation: Record<string, unknown>; richPurposes?: Array<"meta-description" | "canonical" | "schema" | "internal-link"> } | null;
  rightsConfirmedImages?: Array<{ id: string; fileName: string; contentType: string; sizeBytes: number; altText: string; slot: string; rightsConfirmedAt: string }>;
  boundary: string;
};
type FieldDescriptor = { name: string; type: string; readonly: boolean; source: string };
type Capabilities = { observedAt: string; media: { uploadSupported: boolean; userCanUpload: boolean }; page: { customWritableFields: FieldDescriptor[]; registeredMetaKeys: string[]; observedMetaKeys: string[] }; post: { customWritableFields: FieldDescriptor[]; registeredMetaKeys: string[]; observedMetaKeys: string[] }; redirectRouteCandidates: string[]; boundary: string };
type Resource = { id: string; type: "page" | "post"; link: string; status: string; slug: string; title: string; content: string; excerpt: string; parent: number; featuredMedia: number; modifiedAt: string; meta?: Record<string, unknown>; restFields?: Record<string, unknown>; editableMetaKeys?: string[]; editableRestFields?: FieldDescriptor[] };
type Workflow = { id: string; actionId: string; actionType: string; connectorId: string; state: string; waitingReason?: string; result?: Record<string, unknown>; updatedAt: string };
type Receipt = { id: string; workflowId: string; status: string; note: string; checkedAt?: string | null };

const fieldStyle = { width: "100%", padding: 10, boxSizing: "border-box" as const };

export function WordPressExecution({ businessId }: { businessId: string }) {
  const [state, setState] = useState<ManagedState | null>(null);
  const [resources, setResources] = useState<Resource[]>([]);
  const [selected, setSelected] = useState<Resource | null>(null);
  const [resourceType, setResourceType] = useState<"page" | "post">("page");
  const [mode, setMode] = useState<"update" | "create">("update");
  const [search, setSearch] = useState("");
  const [connection, setConnection] = useState({ siteUrl: "", username: "", applicationPassword: "" });
  const [form, setForm] = useState({ title: "", content: "", excerpt: "", slug: "", status: "draft", parent: "0", featuredMedia: "0" });
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [mediaAssetId, setMediaAssetId] = useState("");
  const [richFieldPath, setRichFieldPath] = useState("");
  const [richFieldValue, setRichFieldValue] = useState("");
  const [publicExpectedValue, setPublicExpectedValue] = useState("");
  const [schemaType, setSchemaType] = useState("");
  const [internalLinkHref, setInternalLinkHref] = useState("");
  const [internalLinkAnchor, setInternalLinkAnchor] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const loadState = useCallback(async () => {
    const response = await fetch(`/api/connections/wordpress?businessId=${encodeURIComponent(businessId)}`, { cache: "no-store" });
    const payload = await response.json() as ManagedState & { error?: string };
    if (!response.ok) throw new Error(payload.error || "WordPress state could not be loaded.");
    setState(payload);
    setConnection((old) => ({ ...old, siteUrl: old.siteUrl || payload.connection?.siteRoot || payload.business.website || "", username: old.username || payload.connection?.username || "" }));
  }, [businessId]);

  const api = useCallback(async (url: string, body: Record<string, unknown>) => {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json() as { result?: unknown; state?: ManagedState; error?: string };
    if (!response.ok) throw new Error(payload.error || "Operation failed.");
    return payload;
  }, []);

  const loadExecution = useCallback(async () => {
    const [wf, vr] = await Promise.all([
      api("/api/workflows", { businessId, operation: "list" }),
      api("/api/verifications", { businessId, operation: "list" }),
    ]);
    setWorkflows(Array.isArray(wf.result) ? wf.result as Workflow[] : []);
    setReceipts(Array.isArray(vr.result) ? vr.result as Receipt[] : []);
  }, [api, businessId]);

  useEffect(() => { queueMicrotask(() => { void Promise.all([loadState(), loadExecution()]).catch((cause) => setError(cause instanceof Error ? cause.message : "Load failed.")); }); }, [loadExecution, loadState]);

  const connect = async () => {
    setBusy("connect"); setError(""); setNotice("");
    try {
      const response = await fetch("/api/connections/wordpress", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ businessId, operation: "connect", ...connection }) });
      const payload = await response.json() as ManagedState & { error?: string };
      if (!response.ok) throw new Error(payload.error || "WordPress connection failed.");
      setState(payload); setConnection((old) => ({ ...old, applicationPassword: "" }));
      setNotice("WordPress connected and authenticated for this managed business.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Connection failed."); }
    finally { setBusy(""); }
  };

  const discoverCapabilities = async () => {
    setBusy("capabilities"); setError("");
    try {
      const response = await fetch(`/api/connections/wordpress/content?businessId=${encodeURIComponent(businessId)}&capabilities=1`, { cache: "no-store" });
      const payload = await response.json() as { capabilities?: Capabilities; error?: string };
      if (!response.ok || !payload.capabilities) throw new Error(payload.error || "WordPress capabilities could not be discovered.");
      setCapabilities(payload.capabilities);
      setNotice("Fresh authenticated WordPress REST capabilities discovered. Only proven fields/media permissions can be prepared for rich execution.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Capability discovery failed."); }
    finally { setBusy(""); }
  };

  const listResources = async () => {
    setBusy("list"); setError("");
    try {
      const response = await fetch(`/api/connections/wordpress/content?businessId=${encodeURIComponent(businessId)}&type=${resourceType}&search=${encodeURIComponent(search)}`, { cache: "no-store" });
      const payload = await response.json() as { resources?: Resource[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "WordPress content could not be loaded.");
      setResources(payload.resources || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Load failed."); }
    finally { setBusy(""); }
  };

  const choose = async (resource: Resource) => {
    setBusy(`resource-${resource.id}`); setError("");
    try {
      const response = await fetch(`/api/connections/wordpress/content?businessId=${encodeURIComponent(businessId)}&type=${resource.type}&resourceId=${resource.id}`, { cache: "no-store" });
      const payload = await response.json() as { resource?: Resource; error?: string };
      if (!response.ok || !payload.resource) throw new Error(payload.error || "WordPress resource could not be loaded.");
      const full = payload.resource; setSelected(full); setMode("update"); setRichFieldPath(""); setRichFieldValue(""); setPublicExpectedValue("");
      setForm({ title: full.title, content: full.content, excerpt: full.excerpt, slug: full.slug, status: ["draft","pending","private","publish"].includes(full.status) ? full.status : "draft", parent: String(full.parent || 0), featuredMedia: String(full.featuredMedia || 0) });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Resource load failed."); }
    finally { setBusy(""); }
  };

  const newResource = () => { setSelected(null); setMode("create"); setRichFieldPath(""); setRichFieldValue(""); setPublicExpectedValue(""); setForm({ title: "", content: "", excerpt: "", slug: "", status: "draft", parent: "0", featuredMedia: "0" }); };

  const payload = useMemo(() => ({
    title: form.title,
    content: form.content,
    excerpt: form.excerpt,
    ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
    status: form.status as "draft" | "pending" | "private" | "publish",
    ...(resourceType === "page" ? { parent: Math.max(0, Number(form.parent) || 0) } : {}),
    featuredMedia: Math.max(0, Number(form.featuredMedia) || 0),
  }), [form, resourceType]);

  const richPurpose = state?.currentAction?.richPurposes?.[0] || "";
  const resourceCapabilities = capabilities ? (resourceType === "post" ? capabilities.post : capabilities.page) : null;
  const richFieldOptions = useMemo(() => {
    const meta = Array.from(new Set([...(resourceCapabilities?.registeredMetaKeys || []), ...(resourceCapabilities?.observedMetaKeys || []), ...(selected?.editableMetaKeys || [])])).sort().map((key) => ({ value: `meta.${key}`, label: `meta.${key}` }));
    const rest = Array.from(new Set([...(resourceCapabilities?.customWritableFields || []).map((field) => field.name), ...(selected?.editableRestFields || []).map((field) => field.name)])).sort().map((key) => ({ value: `rest.${key}`, label: `REST field: ${key}` }));
    return [...meta, ...rest];
  }, [resourceCapabilities, selected]);

  const prepare = async () => {
    setBusy("prepare"); setError(""); setNotice("");
    try {
      const exactPayload: Record<string, unknown> = { ...payload };
      let semanticMapping: Record<string, unknown> | undefined;
      if (richPurpose === "internal-link") {
        semanticMapping = { purpose: richPurpose, internalLinkHref: internalLinkHref.trim(), internalLinkAnchor: internalLinkAnchor.trim() };
      } else if (richPurpose) {
        if (!richFieldPath) throw new Error("Choose the exact capability-proven WordPress REST/meta field for this rich action.");
        let parsedValue: unknown = richFieldValue;
        const trimmed = richFieldValue.trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed === "true" || trimmed === "false" || /^-?\d+(?:\.\d+)?$/.test(trimmed)) { try { parsedValue = JSON.parse(trimmed); } catch { parsedValue = richFieldValue; } }
        if (richFieldPath.startsWith("meta.")) exactPayload.meta = { [richFieldPath.slice(5)]: parsedValue };
        else if (richFieldPath.startsWith("rest.")) exactPayload.restFields = { [richFieldPath.slice(5)]: parsedValue };
        semanticMapping = { purpose: richPurpose, fieldPath: richFieldPath, ...(publicExpectedValue.trim() ? { publicExpectedValue: publicExpectedValue.trim() } : {}), ...(richPurpose === "schema" ? { schemaType: schemaType.trim() } : {}) };
      }
      const response = await api("/api/connections/wordpress/content", { businessId, mode, resourceType, resourceId: selected?.id, payload: exactPayload, ...(mediaAssetId ? { mediaAssetId } : {}), ...(semanticMapping ? { semanticMapping } : {}) });
      if (response.state) setState(response.state);
      else await loadState();
      setNotice("Exact WordPress payload locked into the current Growth Action. Refresh connector capabilities and re-authorize this changed action contract before execution.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Preparation failed."); }
    finally { setBusy(""); }
  };

  const governed = async (name: string, url: string, body: Record<string, unknown>) => {
    setBusy(name); setError(""); setNotice("");
    try {
      const response = await api(url, { businessId, ...body });
      setNotice(name === "connectors" ? "Connector capabilities refreshed against the exact action contract." : name === "policy" ? "Policy evaluated against the current action hash." : name === "approve" ? "Current action hash approved. Re-evaluate policy before queueing." : name === "enqueue" ? "Durable workflow created from the immutable authorization snapshot." : name === "execute" ? "Execution dispatched. Refresh workflow state before verification." : name === "verify" ? "Fresh independent verification completed." : name === "rollback" ? "Rollback intent recorded. A separate protected restore action is now current and must be re-authorized." : "Saved.");
      await Promise.all([loadState(), loadExecution()]);
      return response;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Operation failed."); }
    finally { setBusy(""); }
  };

  const currentWorkflow = state?.currentAction ? workflows.find((item) => item.actionId === state.currentAction?.id) || null : null;
  const currentReceipt = currentWorkflow ? receipts.find((item) => item.workflowId === currentWorkflow.id) || null : null;

  if (!state) return <main style={{ padding: 18, maxWidth: 900, margin: "0 auto" }}><h1>Website execution</h1><p>{error || "Loading…"}</p></main>;
  return <main style={{ padding: 16, maxWidth: 920, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
    <a href={`/clients/${encodeURIComponent(businessId)}/onboarding`}>← Managed-client launch</a>
    <header style={{ margin: "18px 0" }}><small>Growth OS v0.53 · Rich governed WordPress execution</small><h1>{state.business.name}</h1><p>{state.currentAction ? <><strong>Current Growth Action:</strong> {state.currentAction.objective} · <code>{state.currentAction.actionType}</code></> : "Compile a Next Best Action first."}</p></header>
    {error && <p style={{ padding: 12, border: "1px solid #c33", borderRadius: 10 }}>{error}</p>}
    {notice && <p style={{ padding: 12, border: "1px solid #5a5", borderRadius: 10 }}>{notice}</p>}

    <section style={{ padding: 14, border: "1px solid #7775", borderRadius: 12 }}><h2>1. Connect this client’s WordPress</h2>
      {state.connection?.status === "connected" ? <p><strong>✓ {state.connection.label || state.connection.siteRoot}</strong><br />Username: {state.connection.username}</p> : <p>Use a WordPress Application Password for an account that is authorized to edit this client’s site.</p>}
      <label>Site URL<input style={fieldStyle} value={connection.siteUrl} onChange={(e) => setConnection((old) => ({ ...old, siteUrl: e.target.value }))} /></label>
      <label>Username<input style={fieldStyle} autoComplete="username" value={connection.username} onChange={(e) => setConnection((old) => ({ ...old, username: e.target.value }))} /></label>
      <label>Application Password<input style={fieldStyle} type="password" autoComplete="new-password" value={connection.applicationPassword} onChange={(e) => setConnection((old) => ({ ...old, applicationPassword: e.target.value }))} placeholder={state.connection?.status === "connected" ? "Enter only to replace the saved credential" : "xxxx xxxx xxxx xxxx xxxx xxxx"} /></label>
      <button disabled={!!busy || !connection.applicationPassword} onClick={() => void connect()}>{busy === "connect" ? "Connecting…" : state.connection?.status === "connected" ? "Replace + verify connection" : "Connect + verify"}</button> {state.connection?.status === "connected" && <button disabled={!!busy} onClick={() => void discoverCapabilities()}>{busy === "capabilities" ? "Discovering…" : "Discover site capabilities"}</button>}
      {capabilities && <div style={{ marginTop: 10, padding: 10, border: "1px solid #7774", borderRadius: 9 }}><strong>Fresh capability snapshot</strong><br /><small>Observed {capabilities.observedAt}</small><p>Media upload: <strong>{capabilities.media.uploadSupported ? "supported" : "not proven"}</strong> · Custom page fields: {capabilities.page.customWritableFields.length} · Custom post fields: {capabilities.post.customWritableFields.length}</p>{capabilities.redirectRouteCandidates.length > 0 && <p><strong>Redirect-like routes detected:</strong> {capabilities.redirectRouteCandidates.slice(0, 5).join(", ")}<br /><small>Detection only. v0.53 does not claim redirect execution until an exact route contract is implemented.</small></p>}</div>}
    </section>

    <section style={{ marginTop: 14, padding: 14, border: "1px solid #7775", borderRadius: 12 }}><h2>2. Lock the exact website change</h2>
      <p>Growth OS will not turn a generic recommendation into a blind CMS write. Choose the exact page/post and review the exact fields first.</p>
      <select value={resourceType} onChange={(e) => { setResourceType(e.target.value === "post" ? "post" : "page"); setResources([]); setSelected(null); }}><option value="page">Page</option><option value="post">Post</option></select>
      <input style={{ ...fieldStyle, marginTop: 8 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search WordPress content" />
      <button disabled={!!busy || state.connection?.status !== "connected"} onClick={() => void listResources()}>{busy === "list" ? "Loading…" : "Load WordPress content"}</button> <button disabled={!!busy || !state.currentAction} onClick={newResource}>Create new {resourceType}</button>
      {resources.map((resource) => <button key={resource.id} style={{ display: "block", width: "100%", textAlign: "left", marginTop: 7, padding: 9 }} onClick={() => void choose(resource)}>#{resource.id} · {resource.title || resource.slug || "Untitled"} · {resource.status}</button>)}
      {(selected || mode === "create") && <div style={{ marginTop: 14 }}>
        <p><strong>{mode === "update" ? `Editing #${selected?.id}` : `Creating new ${resourceType}`}</strong>{selected?.link ? <> · <a href={selected.link} target="_blank" rel="noreferrer">open current ↗</a></> : null}</p>
        <label>Title<input style={fieldStyle} value={form.title} onChange={(e) => setForm((old) => ({ ...old, title: e.target.value }))} /></label>
        <label>Slug<input style={fieldStyle} value={form.slug} onChange={(e) => setForm((old) => ({ ...old, slug: e.target.value }))} /></label>
        <label>Status<select style={fieldStyle} value={form.status} onChange={(e) => setForm((old) => ({ ...old, status: e.target.value }))}><option value="draft">Draft</option><option value="pending">Pending</option><option value="private">Private</option><option value="publish">Publish</option></select></label>
        <label>Excerpt<textarea style={{ ...fieldStyle, minHeight: 90 }} value={form.excerpt} onChange={(e) => setForm((old) => ({ ...old, excerpt: e.target.value }))} /></label>
        <label>Content (WordPress raw HTML/blocks)<textarea style={{ ...fieldStyle, minHeight: 320, fontFamily: "monospace" }} value={form.content} onChange={(e) => setForm((old) => ({ ...old, content: e.target.value }))} /></label>
        {resourceType === "page" && <label>Parent page ID<input style={fieldStyle} inputMode="numeric" value={form.parent} onChange={(e) => setForm((old) => ({ ...old, parent: e.target.value }))} /></label>}
        <label>Existing featured media ID<input style={fieldStyle} inputMode="numeric" value={form.featuredMedia} onChange={(e) => setForm((old) => ({ ...old, featuredMedia: e.target.value }))} /></label>
        {(state.rightsConfirmedImages || []).length > 0 && <label>Rights-confirmed Website Studio image (optional)<select style={fieldStyle} value={mediaAssetId} onChange={(e) => setMediaAssetId(e.target.value)}><option value="">Do not upload/bind a new image</option>{(state.rightsConfirmedImages || []).map((asset) => <option key={asset.id} value={asset.id}>{asset.fileName} · {asset.altText}</option>)}</select><small>If selected, its bytes are SHA-256 locked before approval and the workflow reconciles the WordPress media item by deterministic hash-derived slug.</small></label>}
        {richPurpose && <div style={{ marginTop: 12, padding: 11, border: "1px solid #7774", borderRadius: 9 }}><strong>Rich action mapping: {richPurpose}</strong><p>This Growth Action requires a capability-proven WordPress field or an exact public link expectation. Plugin names alone never grant this permission.</p>
          {richPurpose === "internal-link" ? <><label>Exact internal-link URL<input style={fieldStyle} value={internalLinkHref} onChange={(e) => setInternalLinkHref(e.target.value)} placeholder="https://example.com/target" /></label><label>Exact visible anchor text<input style={fieldStyle} value={internalLinkAnchor} onChange={(e) => setInternalLinkAnchor(e.target.value)} /></label><small>Add the matching link to the approved Content field above. Verification will look for this exact href + anchor on the fresh public page.</small></> : <><label>Capability-proven field<select style={fieldStyle} value={richFieldPath} onChange={(e) => { const path = e.target.value; setRichFieldPath(path); if (path.startsWith("meta.")) setRichFieldValue(String(selected?.meta?.[path.slice(5)] ?? "")); else if (path.startsWith("rest.")) { const current = selected?.restFields?.[path.slice(5)]; setRichFieldValue(typeof current === "string" ? current : current === undefined ? "" : JSON.stringify(current, null, 2)); } }}><option value="">Select exact REST/meta field</option>{richFieldOptions.map((field) => <option key={field.value} value={field.value}>{field.label}</option>)}</select></label><label>Exact field value<textarea style={{ ...fieldStyle, minHeight: richPurpose === "schema" ? 150 : 80, fontFamily: richPurpose === "schema" ? "monospace" : undefined }} value={richFieldValue} onChange={(e) => setRichFieldValue(e.target.value)} placeholder={richPurpose === "schema" ? '{"@context":"https://schema.org","@type":"LocalBusiness"}' : "Exact approved value"} /></label>{richPurpose === "schema" && <label>Public schema @type that must be observed<input style={fieldStyle} value={schemaType} onChange={(e) => setSchemaType(e.target.value)} placeholder="LocalBusiness" /></label>}<label>Exact public rendered value (optional)<input style={fieldStyle} value={publicExpectedValue} onChange={(e) => setPublicExpectedValue(e.target.value)} placeholder={richPurpose === "canonical" ? "https://example.com/exact-page/" : "Leave empty when plugin rendering transforms the stored value"} /></label></>}
        </div>}
        <button disabled={!!busy || !state.currentAction || (!form.title.trim() && mode === "create")} onClick={() => { if (window.confirm("Lock this exact WordPress payload/capability/media contract into the current Growth Action? Any previous approval becomes stale and must be repeated.")) void prepare(); }}>{busy === "prepare" ? "Locking…" : "Lock exact WordPress change"}</button>
      </div>}
    </section>

    <section style={{ marginTop: 14, padding: 14, border: "1px solid #7775", borderRadius: 12 }}><h2>3. Authorize → execute → verify</h2>
      <p>{state.currentAction?.prepared ? <><strong>✓ Exact WordPress contract prepared.</strong> Connector: {state.currentAction.executionConnector}</> : "Prepare the exact WordPress contract first."}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button disabled={!!busy || !state.currentAction?.prepared} onClick={() => void governed("connectors", "/api/connectors", {})}>1 · Refresh connector</button>
        <button disabled={!!busy || !state.currentAction?.prepared} onClick={() => void governed("policy", "/api/policy", { operation: "evaluate" })}>2 · Evaluate policy</button>
        <button disabled={!!busy || !state.currentAction?.prepared} onClick={() => { if (window.confirm("Approve this exact immutable WordPress Growth Action contract?")) void governed("approve", "/api/policy", { operation: "approve-action", note: "Approved from the mobile WordPress execution screen after reviewing the exact target and payload." }); }}>3 · Approve exact action</button>
        <button disabled={!!busy || !state.currentAction?.prepared} onClick={() => void governed("policy", "/api/policy", { operation: "evaluate" })}>4 · Re-evaluate authorization</button>
        <button disabled={!!busy || !state.currentAction?.prepared} onClick={() => void governed("enqueue", "/api/workflows", { operation: "enqueue-current" })}>5 · Create durable workflow</button>
      </div>
      {currentWorkflow && <article style={{ marginTop: 12, padding: 12, border: "1px solid #7775", borderRadius: 10 }}><p><strong>Workflow:</strong> {currentWorkflow.state} · {currentWorkflow.connectorId}</p>{currentWorkflow.waitingReason && <p>{currentWorkflow.waitingReason}</p>}
        {currentWorkflow.state === "queued" && <button disabled={!!busy} onClick={() => void governed("execute", "/api/workflows", { operation: "execute-once", workflowId: currentWorkflow.id })}>6 · Run approved execution</button>}
        {currentWorkflow.state === "waiting-human" && currentWorkflow.connectorId === "wordpress" && <button disabled={!!busy} onClick={() => { if (window.confirm("I reconciled the external WordPress state and want to retry the same immutable workflow.")) void governed("resume", "/api/workflows", { operation: "resume", workflowId: currentWorkflow.id, reconciled: true, note: "External WordPress state reconciled by operator." }); }}>Reconcile + requeue</button>}
        {currentWorkflow.state === "succeeded" && <><button disabled={!!busy} onClick={() => void governed("verify", "/api/verifications", { operation: "verify-workflow", workflowId: currentWorkflow.id })}>7 · Verify independently</button> {state.currentAction?.implementation?.mode === "update" && <button disabled={!!busy} onClick={() => { if (window.confirm("Request rollback? This only creates a separate protected restore action; it does not undo anything until that new action is re-authorized and executed.")) void governed("rollback", "/api/workflows", { operation: "request-rollback", workflowId: currentWorkflow.id, note: "Operator requested exact WordPress restore from mobile execution screen." }); }}>Request governed rollback</button>}</>}
        {currentReceipt && <p><strong>Verification:</strong> {currentReceipt.status}{currentReceipt.checkedAt ? ` · ${currentReceipt.checkedAt}` : ""}<br /><small>{currentReceipt.note}</small></p>}
      </article>}
    </section>
    <p style={{ marginTop: 20, opacity: .75 }}>{state.boundary}</p>
  </main>;
}
