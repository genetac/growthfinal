"use client";
// The approval screen's view: open engine requests with their decision controls, and recent decisions.
// It holds only what the person types (notes, the confirmation step); the data comes from
// /api/engine-approvals through EngineApprovalsWorkspace.
import { useState } from "react";
import type { EngineApprovalItem, EngineApprovalStatus, EngineApprovalsState } from "@/lib/engine-approvals";

export type EngineDecision = "approved" | "rejected";

const RISKS: Record<string, { label: string; tone: string; meaning: string }> = {
  "read-only": { label: "Read only", tone: "dw-optional", meaning: "reads data and changes nothing" },
  "external-cost": { label: "External cost", tone: "dw-planned", meaning: "may spend money with an outside provider" },
  "writes-data": { label: "Writes data", tone: "dw-running", meaning: "changes data" },
  publishes: { label: "Publishes", tone: "dw-attention", meaning: "publishes outside this workspace" },
  destructive: { label: "Destructive", tone: "dw-attention", meaning: "deletes or overwrites data" },
};

const STATUSES: Record<EngineApprovalStatus, { label: string; tone: string }> = {
  pending: { label: "Waiting", tone: "dw-running" },
  approved: { label: "Approved", tone: "dw-observed" },
  rejected: { label: "Rejected", tone: "dw-attention" },
  expired: { label: "Expired", tone: "dw-missing" },
};

function riskOf(risk: string) {
  return RISKS[risk] || { label: risk || "Not declared", tone: "dw-attention", meaning: "has a risk level this screen does not know" };
}

function formatTime(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Time left until `iso`, measured from when the server produced the list. */
function timeLeft(iso: string, from: string) {
  const ms = Date.parse(iso) - Date.parse(from);
  if (!Number.isFinite(ms) || ms <= 0) return "now";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

function scopeName(item: EngineApprovalItem) {
  return item.business ? item.business.name : "the whole workspace";
}

export function EngineApprovalsPanel({
  state,
  error = "",
  busy = "",
  onDecide,
  onReload,
}: {
  state: EngineApprovalsState | null;
  error?: string;
  /** "load" while the list loads, or the id of the request whose decision is being saved. */
  busy?: string;
  onDecide?: (item: EngineApprovalItem, decision: EngineDecision, note: string) => void;
  onReload?: () => void;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState<{ id: string; decision: EngineDecision } | null>(null);

  const card = (item: EngineApprovalItem, generatedAt: string) => {
    const risk = riskOf(item.risk);
    const asking = confirming?.id === item.approvalId ? confirming.decision : null;
    return (
      <article key={item.approvalId} className="gw-engine-approval" aria-label={`${item.commandId} ${item.commandVersion} for ${scopeName(item)}`}>
        <header>
          <div>
            <strong>{item.commandId}</strong>
            <small>Version {item.commandVersion} · requested {formatTime(item.requestedAt)}</small>
          </div>
          <span className={"dw-badge " + risk.tone} title={"Declared risk: " + risk.meaning}>{risk.label}</span>
        </header>
        <dl>
          <div><dt>Business</dt><dd>{item.business ? item.business.name : "Whole workspace"}</dd></div>
          {item.project && <div><dt>Delivery project</dt><dd>{item.project.key}</dd></div>}
          <div><dt>Requested by</dt><dd>{item.requestedBy.credentialName}<small>{item.requestedBy.actorId}</small></dd></div>
          <div><dt>Declared permissions</dt><dd>{item.permissions.length ? item.permissions.join(", ") : "None declared"}</dd></div>
          <div><dt>Expires</dt><dd>{formatTime(item.expiresAt)}<small>in {timeLeft(item.expiresAt, generatedAt)}</small></dd></div>
          <div><dt>Input digest</dt><dd><code title={item.inputDigest}>{item.inputDigest.slice(0, 16)}…</code></dd></div>
        </dl>
        <p className="gw-engine-meaning">
          The engine declares that this command {risk.meaning}. Approving lets the engine run it on exactly this input, for {scopeName(item)}, until the approval expires.
        </p>
        {item.canDecide ? (
          <div className="gw-engine-decide">
            <label>
              Note (optional, kept with the decision)
              <textarea
                value={notes[item.approvalId] || ""}
                maxLength={500}
                rows={2}
                disabled={!!busy}
                onChange={(event) => {
                  const value = event.target.value;
                  setNotes((current) => ({ ...current, [item.approvalId]: value }));
                }}
              />
            </label>
            {asking ? (
              <div className="gw-engine-confirm" role="group" aria-label="Confirm the decision">
                <p>
                  {asking === "approved" ? "Approve" : "Reject"} {item.commandId} {item.commandVersion} for {scopeName(item)}? A decision cannot be changed.
                </p>
                <div className="gw-provider-actions">
                  <button
                    type="button"
                    className={asking === "approved" ? "cui-primary" : "cui-secondary"}
                    disabled={!!busy}
                    onClick={() => {
                      setConfirming(null);
                      onDecide?.(item, asking, (notes[item.approvalId] || "").trim());
                    }}
                  >
                    {asking === "approved" ? "Confirm approval" : "Confirm rejection"}
                  </button>
                  <button type="button" className="cui-secondary" disabled={!!busy} onClick={() => setConfirming(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="gw-provider-actions">
                <button type="button" className="cui-primary" disabled={!!busy} onClick={() => setConfirming({ id: item.approvalId, decision: "approved" })}>Approve</button>
                <button type="button" className="cui-secondary" disabled={!!busy} onClick={() => setConfirming({ id: item.approvalId, decision: "rejected" })}>Reject</button>
              </div>
            )}
            {busy === item.approvalId && <p role="status">Saving the decision…</p>}
          </div>
        ) : (
          <p className="gw-engine-locked">Only the workspace owner, or an admin with access to this business, can decide this request.</p>
        )}
      </article>
    );
  };

  const historyRow = (item: EngineApprovalItem) => {
    const status = STATUSES[item.status];
    return (
      <li key={item.approvalId}>
        <span className={"dw-badge " + status.tone}>{status.label}</span>
        <div>
          <strong>{item.commandId} {item.commandVersion}</strong>
          <small>
            {item.business ? item.business.name : "Whole workspace"} ·{" "}
            {item.status === "expired"
              ? "expired " + formatTime(item.expiresAt) + " without a decision"
              : `${item.decidedBy || "unknown"}, ${formatTime(item.decidedAt)}${item.expired ? " · approval expired" : ""}`}
          </small>
          {item.decisionNote && <p>Note: {item.decisionNote}</p>}
        </div>
      </li>
    );
  };

  return (
    <>
      <section className="gw-page-heading">
        <div>
          <p className="cui-eyebrow">ENGINE APPROVALS</p>
          <h1>Decide what the engine may do.</h1>
          <p>A connected engine asks here before it runs a command that needs approval. The workspace owner, or an admin with access to the business, approves or rejects each request.</p>
        </div>
        {onReload && (
          <button type="button" className="cui-secondary" disabled={!!busy} onClick={onReload}>
            {busy === "load" ? "Refreshing…" : "Refresh"}
          </button>
        )}
      </section>
      <div className="gw-engine-approvals">
        {error && <p className="gw-settings-notice" role="alert">{error}</p>}
        {!state ? (
          !error && <p role="status">Loading engine approvals…</p>
        ) : (
          <>
            {!state.viewer.canApprove && (
              <p className="gw-settings-notice">You can see the requests for your businesses. Only the workspace owner or an admin can decide them.</p>
            )}
            <div className="gw-engine-summary">
              <span><strong>{state.openTotal}</strong> waiting for a decision</span>
              <span><strong>{state.recent.length}</strong> recent decisions or expiries</span>
            </div>
            <section aria-labelledby="engine-approvals-open">
              <div className="dw-subheading">
                <h2 id="engine-approvals-open">Waiting for a decision</h2>
                <p>Soonest expiry first. Check the command, its declared risk and the business before you decide.</p>
              </div>
              {state.open.length === 0 ? (
                <div className="dw-empty">
                  <strong>Nothing is waiting for a decision</strong>
                  <p>When a connected engine asks before running a command, the request appears here.</p>
                </div>
              ) : (
                state.open.map((item) => card(item, state.generatedAt))
              )}
              {state.openTotal > state.open.length && (
                <p className="dw-note">Showing the {state.open.length} requests that expire first, of {state.openTotal}.</p>
              )}
            </section>
            <section aria-labelledby="engine-approvals-recent">
              <div className="dw-subheading">
                <h2 id="engine-approvals-recent">Recent decisions</h2>
                <p>A decision is final. An expired request can no longer be decided; the engine has to ask again.</p>
              </div>
              {state.recent.length === 0 ? <p className="dw-note">No decisions yet.</p> : <ul className="gw-engine-history">{state.recent.map(historyRow)}</ul>}
            </section>
            <p className="dw-note">{state.boundary}</p>
          </>
        )}
      </div>
    </>
  );
}
