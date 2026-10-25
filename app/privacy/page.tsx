import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="policy-page">
      <Link className="launch-brand" href="/"><span>GO</span><strong>Growth OS</strong></Link>
      <article>
        <p className="eyebrow">Privacy</p>
        <h1>Growth OS privacy principles</h1>
        <p>Growth OS stores account identity, workspace records, supplied business information, scan evidence, approvals, usage and billing identifiers required to provide the service.</p>
        <h2>Evidence and integrations</h2>
        <p>Provider credentials remain server-side. Missing provider data is not simulated. Google Maps capture records only information visibly loaded during an operator-controlled session.</p>
        <h2>Analytics</h2>
        <p>Generated websites can use consent-gated first-party analytics. The system stores an anonymous session hash and permitted events, not raw advertising identifiers.</p>
        <h2>Control</h2>
        <p>Workspace owners can export their complete workspace. Production launch still requires the operator to publish final controller identity, contact, retention and deletion details for the chosen jurisdiction.</p>
      </article>
    </main>
  );
}
