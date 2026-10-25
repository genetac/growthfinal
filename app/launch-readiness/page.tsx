"use client";
import { useEffect, useState } from "react";

type Check = { id: string; label: string; state: "ready" | "blocked" | "warning"; detail: string };
type State = { engineVersion: string; status: string; ready: number; blocked: number; warning: number; checks: Check[]; boundary: string; error?: string };
type ActiveCheck = { state: "ready" | "blocked" | "waiting"; detail: string; observedAt?: string };
type Certification = {
  id: string;
  releaseVersion: string;
  status: "running" | "passed" | "passed-with-warnings" | "failed";
  active: Record<string, ActiveCheck>;
  lastError: string;
  startedAt: string;
  completedAt?: string | null;
  boundary: string;
};

const certificationLabel: Record<string, string> = {
  d1: "D1 write/read",
  r2: "R2 put/get/delete",
  durableObject: "Durable Object RPC",
  queue: "Execution Queue",
  workflow: "Cloudflare Workflow",
};

export default function LaunchReadinessPage() {
  const [state, setState] = useState<State | null>(null);
  const [certification, setCertification] = useState<Certification | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);

  const load = async () => {
    const response = await fetch("/api/launch/readiness", { cache: "no-store" });
    const payload = await response.json() as State;
    if (!response.ok) throw new Error(payload.error || "Readiness check failed.");
    setState(payload);
  };
  const loadCertification = async (runId = "") => {
    const response = await fetch(`/api/launch/certification${runId ? `?runId=${encodeURIComponent(runId)}` : ""}`, { cache: "no-store" });
    const payload = await response.json() as { run?: Certification | null; error?: string };
    if (!response.ok) throw new Error(payload.error || "Certification state could not be read.");
    setCertification(payload.run || null);
    return payload.run || null;
  };
  const startCertification = async () => {
    setStarting(true); setError("");
    try {
      const response = await fetch("/api/launch/certification", { method: "POST" });
      const payload = await response.json() as { run?: Certification; error?: string };
      if (!response.ok || !payload.run) throw new Error(payload.error || "Certification could not be started.");
      setCertification(payload.run);
    } finally { setStarting(false); }
  };

  useEffect(() => {
    queueMicrotask(() => {
      void Promise.all([load(), loadCertification()]).catch((cause) => setError(cause instanceof Error ? cause.message : "Readiness check failed."));
    });
  }, []);
  useEffect(() => {
    if (!certification || certification.status !== "running") return;
    const timer = window.setInterval(() => {
      void loadCertification(certification.id).catch((cause) => setError(cause instanceof Error ? cause.message : "Certification polling failed."));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [certification]);

  return <main style={{ padding: 16, maxWidth: 820, margin: "0 auto", fontFamily: "system-ui, sans-serif" }}>
    <a href="/prospects">← Growth OS</a>
    <h1>Production launch readiness & certification</h1>
    <p>v1.0 RC separates passive configuration checks from an explicit active no-client infrastructure drill.</p>
    {error && <p style={{ color: "#b33" }}>{error}</p>}
    {!state ? <p>Checking runtime…</p> : <>
      <h2>{state.status === "ready" ? "PASSIVE READY" : state.status === "ready-with-warnings" ? "PASSIVE READY WITH WARNINGS" : "PASSIVE BLOCKED"}</h2>
      <p>{state.ready} ready · {state.warning} warning · {state.blocked} blocked</p>
      <section style={{ display: "grid", gap: 10 }}>
        {state.checks.map((check) => <article key={check.id} style={{ border: `1px solid ${check.state === "ready" ? "#6a6" : check.state === "warning" ? "#aa7" : "#c66"}`, borderRadius: 12, padding: 14 }}>
          <strong>{check.state === "ready" ? "✓" : check.state === "warning" ? "!" : "✕"} {check.label}</strong>
          <p style={{ marginBottom: 0 }}>{check.detail}</p>
        </article>)}
      </section>
      <button style={{ marginTop: 16 }} onClick={() => void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Readiness check failed."))}>Re-run passive checks</button>
      <p style={{ opacity: .75 }}>{state.boundary}</p>
    </>}

    <hr style={{ margin: "28px 0" }} />
    <h2>Active production drill</h2>
    <p>This writes/deletes one temporary R2 object, pings an isolated Durable Object and sends a fingerprinted synthetic message through the real execution Queue + Workflow. It cannot create or execute a client Growth Action.</p>
    <button disabled={starting || certification?.status === "running" || Boolean(state?.blocked)} onClick={() => void startCertification().catch((cause) => setError(cause instanceof Error ? cause.message : "Certification failed to start."))}>
      {starting ? "Starting…" : certification?.status === "running" ? "Certification running…" : "Run active certification"}
    </button>
    {state?.blocked ? <p><small>Resolve passive blocked gates before running the active drill.</small></p> : null}
    {certification ? <section style={{ marginTop: 16, display: "grid", gap: 10 }}>
      <article style={{ border: "1px solid #777", borderRadius: 12, padding: 14 }}>
        <strong>{certification.status.toUpperCase()}</strong>
        <div><small>Run {certification.id} · release {certification.releaseVersion}</small></div>
        <div><small>Started {certification.startedAt}{certification.completedAt ? ` · completed ${certification.completedAt}` : ""}</small></div>
        {certification.lastError ? <p style={{ color: "#b33" }}>{certification.lastError}</p> : null}
      </article>
      {Object.entries(certification.active || {}).map(([key, check]) => <article key={key} style={{ border: `1px solid ${check.state === "ready" ? "#6a6" : check.state === "blocked" ? "#c66" : "#999"}`, borderRadius: 12, padding: 14 }}>
        <strong>{check.state === "ready" ? "✓" : check.state === "blocked" ? "✕" : "…"} {certificationLabel[key] || key}</strong>
        <p style={{ marginBottom: 0 }}>{check.detail}</p>
      </article>)}
      <p style={{ opacity: .75 }}>{certification.boundary}</p>
    </section> : <p><small>No active production certification has been recorded for this workspace yet.</small></p>}
  </main>;
}
