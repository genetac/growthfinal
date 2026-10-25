"use client";

import { useState } from "react";
import type {
  DossierFeedback,
  DossierSharePermission,
} from "@/lib/types";

export function ClientDossierReview({
  token,
  permission,
  assignedName,
  assignedEmail,
  snapshot,
  initialFeedback,
}: {
  token: string;
  permission: DossierSharePermission;
  assignedName: string;
  assignedEmail: string;
  snapshot: { hash: string; label: string };
  initialFeedback: DossierFeedback | null;
}) {
  const [reviewerName, setReviewerName] = useState(assignedName);
  const [reviewerEmail, setReviewerEmail] = useState(assignedEmail);
  const [note, setNote] = useState("");
  const [latestFeedback, setLatestFeedback] =
    useState<DossierFeedback | null>(initialFeedback);
  const [busy, setBusy] = useState<"approved" | "changes_requested" | "">("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const currentDecision =
    latestFeedback?.snapshotHash === snapshot.hash ? latestFeedback : null;

  const submit = async (decision: "approved" | "changes_requested") => {
    setBusy(decision);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/dossier/${token}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reviewerName,
          reviewerEmail,
          note,
        }),
      });
      const payload = (await response.json()) as {
        feedback?: DossierFeedback;
        error?: string;
      };
      if (!response.ok || !payload.feedback) {
        throw new Error(payload.error || "The review could not be recorded.");
      }
      setLatestFeedback(payload.feedback);
      setMessage(
        decision === "approved"
          ? "This exact dossier version is recorded as approved."
          : "Your requested changes are now visible to the Growth OS operator.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The review could not be recorded.",
      );
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="portal-review" aria-labelledby="client-review-title">
      <div className="portal-review-copy">
        <p className="eyebrow">Client decision</p>
        <h2 id="client-review-title">Review this exact dossier version.</h2>
        <p>
          Your decision is attached to <strong>{snapshot.label}</strong>. If the
          evidence, strategy, command queue or website revision changes, Growth
          OS will mark the earlier decision as superseded and request a new one.
        </p>
        <small>
          This capability link identifies its holder, not a verified account.
          The operator’s publishing and deployment approvals remain separate.
        </small>
      </div>

      {permission === "view" ? (
        <div className="portal-review-view-only">
          <span>View only</span>
          <strong>This link cannot submit a client decision.</strong>
          <p>Ask the operator for a review-enabled dossier link if needed.</p>
        </div>
      ) : (
        <div className="portal-review-form">
          {latestFeedback && !currentDecision && (
            <div className="portal-review-superseded">
              A prior decision exists, but the dossier has changed since it was
              recorded. Review this version again.
            </div>
          )}
          {currentDecision && (
            <div className={`portal-review-state ${currentDecision.decision}`}>
              <span>
                {currentDecision.decision === "approved"
                  ? "Approved"
                  : "Changes requested"}
              </span>
              <strong>{currentDecision.reviewerName}</strong>
              <small>
                {new Date(currentDecision.createdAt).toLocaleString()}
              </small>
              {currentDecision.note && <p>{currentDecision.note}</p>}
            </div>
          )}
          <div className="portal-review-fields">
            <label>
              Your name
              <input
                value={reviewerName}
                onChange={(event) => setReviewerName(event.target.value)}
                maxLength={120}
                required
              />
            </label>
            <label>
              Email {assignedEmail ? "assigned to this link" : "(optional)"}
              <input
                type="email"
                value={reviewerEmail}
                onChange={(event) => setReviewerEmail(event.target.value)}
                maxLength={200}
                readOnly={Boolean(assignedEmail)}
              />
            </label>
            <label className="wide">
              Decision note
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Required when requesting changes; optional when approving."
                maxLength={2_000}
              />
            </label>
          </div>
          {error && <div className="portal-review-message error">{error}</div>}
          {message && (
            <div className="portal-review-message success">{message}</div>
          )}
          <div className="portal-review-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => submit("approved")}
              disabled={Boolean(busy) || !reviewerName.trim()}
            >
              {busy === "approved" ? "Recording…" : "Approve this version"}
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => submit("changes_requested")}
              disabled={Boolean(busy) || !reviewerName.trim()}
            >
              {busy === "changes_requested"
                ? "Recording…"
                : "Request changes"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
