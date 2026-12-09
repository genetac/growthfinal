"use client";
// The admin view `/admin?view=approvals`: loads the engine approval requests and sends decisions.
import { useEffect, useState } from "react";
import type { EngineApprovalItem, EngineApprovalsState } from "@/lib/engine-approvals";
import { EngineApprovalsPanel, type EngineDecision } from "./engine-approvals-panel";

type Failure = { error?: string };

async function readJson<T>(response: Response, fallback: string): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T & Failure;
  if (!response.ok) throw new Error(payload.error || fallback);
  return payload;
}

const loadState = () =>
  fetch("/api/engine-approvals", { cache: "no-store" }).then((response) =>
    readJson<EngineApprovalsState>(response, "Engine approvals could not be loaded."),
  );

export function EngineApprovalsWorkspace() {
  const [state, setState] = useState<EngineApprovalsState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("load");

  useEffect(() => {
    let cancelled = false;
    loadState()
      .then((next) => { if (!cancelled) setState(next); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Engine approvals could not be loaded."); })
      .finally(() => { if (!cancelled) setBusy(""); });
    return () => { cancelled = true; };
  }, []);

  const reload = async () => {
    setBusy("load");
    setError("");
    try {
      setState(await loadState());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Engine approvals could not be loaded.");
    } finally {
      setBusy("");
    }
  };

  const decide = async (item: EngineApprovalItem, decision: EngineDecision, note: string) => {
    setBusy(item.approvalId);
    setError("");
    try {
      const response = await fetch("/api/engine-approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalId: item.approvalId, decision, inputDigest: item.inputDigest, ...(note ? { note } : {}) }),
      });
      const payload = await readJson<{ state: EngineApprovalsState }>(response, "The decision was not saved.");
      setState(payload.state);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The decision was not saved.");
      // A refused decision may mean the request changed meanwhile: show its current state.
      await loadState().then(setState).catch(() => undefined);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="gw-embedded-panel">
      <EngineApprovalsPanel state={state} error={error} busy={busy} onDecide={(item, decision, note) => void decide(item, decision, note)} onReload={() => void reload()} />
    </div>
  );
}
