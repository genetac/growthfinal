"use client";

import { useState } from "react";

export function ProposalResponse({
  token,
  status,
}: {
  token: string;
  status: string;
}) {
  const [decision, setDecision] = useState<"accepted" | "declined" | "">("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  if (["accepted", "declined"].includes(status) || message) {
    return (
      <section className="proposal-response complete">
        <p className="eyebrow">Response recorded</p>
        <h2>{message || `This proposal was ${status}.`}</h2>
        <p>
          This commercial response does not authorize payment, website changes,
          publishing, connector access, or any Growth Action execution.
        </p>
      </section>
    );
  }

  return (
    <section className="proposal-response">
      <p className="eyebrow">Commercial response</p>
      <h2>Respond to this exact proposal snapshot</h2>
      <p>
        Your response is locked to the proposal shown above. Separate service,
        payment, access and implementation approvals may still be required.
      </p>
      <div className="proposal-decision-row">
        <button
          type="button"
          className={decision === "accepted" ? "active" : ""}
          onClick={() => setDecision("accepted")}
        >
          Accept proposal
        </button>
        <button
          type="button"
          className={decision === "declined" ? "active decline" : ""}
          onClick={() => setDecision("declined")}
        >
          Decline proposal
        </button>
      </div>
      <div className="proposal-response-fields">
        <label>
          <span>Your name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          <span>Email (optional)</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="full">
          <span>Note (optional)</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Questions, conditions or context"
          />
        </label>
      </div>
      {error && <p className="proposal-response-error">{error}</p>}
      <button
        type="button"
        className="button primary"
        disabled={busy || !decision || !name.trim()}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const response = await fetch("/api/proposals/respond", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                token,
                decision,
                reviewerName: name,
                reviewerEmail: email,
                note,
              }),
            });
            const payload = (await response.json()) as { error?: string };
            if (!response.ok) {
              throw new Error(
                payload.error || "Proposal response could not be recorded.",
              );
            }
            setMessage(
              decision === "accepted"
                ? "Thank you. Your acceptance was recorded."
                : "Thank you. Your decision was recorded.",
            );
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : "Proposal response could not be recorded.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Recording…" : "Record response"}
      </button>
    </section>
  );
}
