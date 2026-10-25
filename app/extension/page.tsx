import Link from "next/link";
import productConfig from "@/product.config.json";
import { chatGPTSignInPath, getChatGPTUser } from "../chatgpt-auth";
import { StandaloneExtension } from "./standalone-extension";
import { runtimeValue } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function ExtensionProduct() {
  const user = await getChatGPTUser();
  const localMode = runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() !== "true";
  return (
    <main className="extension-product-page">
      <header className="launch-nav">
        <Link className="launch-brand" href="/"><span>GO</span><strong>Growth OS</strong></Link>
        <Link className="button secondary small" href="/app">Open complete platform</Link>
      </header>
      <section className="extension-product-hero">
        <div>
          <p className="eyebrow">Standalone Chrome product</p>
          <h1>Capture the market in Chrome. Keep the full dossier.</h1>
          <p>
            Scout opens the real Google Maps result area, records only visible
            businesses, prioritizes companies without websites, scans real
            websites, and runs manual AI reviews one at a time.
          </p>
          <div className="extension-price"><strong>€79</strong><span>one-time personal license</span></div>
          <StandaloneExtension
            signedIn={Boolean(user) || localMode}
            signInHref={chatGPTSignInPath("/extension")}
            version={productConfig.scoutVersion}
          />
          <small>Stripe delivery activates after the checkout keys and webhook are configured.</small>
        </div>
        <div className="extension-capability-card">
          <span>Scout v{productConfig.scoutVersion}</span>
          <h2>Included</h2>
          <ul>
            <li>Manifest V3 Chrome extension</li>
            <li>Website and visible Maps capture</li>
            <li>No-website-first lead sorting</li>
            <li>Sequential Continue and Review all queue</li>
            <li>Unified dossier and implementation directions</li>
            <li>Optional Growth OS handoff</li>
          </ul>
          <p>No Google Places key is required for visible Maps capture.</p>
        </div>
      </section>
    </main>
  );
}
