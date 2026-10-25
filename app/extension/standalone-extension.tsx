"use client";

import { useEffect, useState } from "react";

export function StandaloneExtension({
  signedIn,
  signInHref,
  version,
}: {
  signedIn: boolean;
  signInHref: string;
  version: string;
}) {
  const [licensed, setLicensed] = useState(false);
  const [loading, setLoading] = useState(signedIn);
  const [error, setError] = useState("");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  useEffect(() => {
    if (!signedIn) return;
    fetch("/api/extension/license", { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as { licensed?: boolean };
        setLicensed(Boolean(payload.licensed));
      })
      .catch(() => setError("License status could not be loaded."))
      .finally(() => setLoading(false));
  }, [signedIn]);

  const purchase = async () => {
    const destination = window.open('about:blank', '_blank');
    if (destination) destination.opener = null;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/billing/extension-checkout", { method: "POST" });
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) throw new Error(payload.error || "Checkout failed.");
      setCheckoutUrl(payload.url);
      if (destination) destination.location.href = payload.url;
      else setError("The checkout tab was blocked. Use the checkout link below; your workspace is preserved.");
      setLoading(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Checkout failed.");
      setLoading(false);
      if (destination) destination.document.body.textContent = 'Checkout could not be prepared. Return to Growth OS and retry; your workspace is preserved.';
    }
  };

  if (!signedIn) {
    return <a className="button primary" href={signInHref} target="_blank" rel="noopener noreferrer">Sign in to purchase</a>;
  }
  if (licensed) {
    return (
      <a className="button primary" href={`/downloads/Growth-OS-Scout-v${version}.zip`} target="_blank" rel="noopener noreferrer" download>
        Download licensed Scout v{version}
      </a>
    );
  }
  return (
    <div className="extension-purchase-action">
      <button className="button primary" onClick={purchase} disabled={loading}>
        {loading ? "Checking license…" : "Buy standalone license"}
      </button>
      {error && <small>{error}</small>}
      {checkoutUrl && <a href={checkoutUrl} target="_blank" rel="noopener noreferrer">Open prepared checkout</a>}
    </div>
  );
}
