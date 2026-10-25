import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { getPublicAgencyOrderPortal } from "@/lib/agency-order-engine";
import { AgencyOrderForm } from "./order-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Grow my business",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function PublicAgencyOrderPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const shared = await getPublicAgencyOrderPortal(token);
  if (!shared) notFound();
  return (
    <main
      className="agency-order-portal"
      style={
        { "--order-accent": shared.branding.accentColor } as CSSProperties
      }
    >
      <header className="agency-order-public-nav">
        <div>
          {shared.branding.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shared.branding.logoUrl}
              alt={`${shared.branding.brandName} logo`}
              referrerPolicy="no-referrer"
            />
          ) : (
            <span>GO</span>
          )}
          <strong>{shared.branding.brandName}</strong>
        </div>
        <small>Secure growth intake</small>
      </header>
      <section className="agency-order-public-hero">
        <p className="eyebrow">{shared.portal.name}</p>
        <h1>{shared.portal.headline}</h1>
        <p>{shared.portal.introduction}</p>
        <div>
          <span>Clear scope</span>
          <span>Human-reviewed match</span>
          <span>No automatic changes</span>
        </div>
      </section>
      <AgencyOrderForm
        token={token}
        defaultCountry={shared.portal.defaultCountry}
        services={shared.services}
        privacyNotice={shared.privacyNotice}
        boundary={shared.boundary}
      />
    </main>
  );
}
