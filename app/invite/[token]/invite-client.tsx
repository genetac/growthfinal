"use client";

import { useState } from "react";

export function InviteClient({ token }: { token: string }) {
  const [status, setStatus] = useState<"ready" | "loading" | "done" | "error">("ready");
  const [message, setMessage] = useState("");
  const accept = async () => {
    setStatus("loading");
    const response = await fetch("/api/team/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const payload = (await response.json()) as { workspaceName?: string; error?: string };
    if (!response.ok) {
      setStatus("error");
      setMessage(payload.error || "Invitation could not be accepted.");
      return;
    }
    setStatus("done");
    setMessage(`You now have access to ${payload.workspaceName || "the workspace"}.`);
  };
  return (
    <div className="invite-action">
      {status === "done" ? (
        <a className="button primary" href="/app">Open Growth OS</a>
      ) : (
        <button className="button primary" onClick={accept} disabled={status === "loading"}>
          {status === "loading" ? "Accepting…" : "Accept workspace invitation"}
        </button>
      )}
      {message && <p className={status === "error" ? "error" : "success"}>{message}</p>}
    </div>
  );
}
