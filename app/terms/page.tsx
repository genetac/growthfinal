import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="policy-page">
      <Link className="launch-brand" href="/"><span>GO</span><strong>Growth OS</strong></Link>
      <article>
        <p className="eyebrow">Terms</p>
        <h1>Responsible use boundary</h1>
        <p>Growth OS provides evidence capture, planning, drafting and governed implementation tools. It does not guarantee search positions, traffic, leads, backlinks or third-party acceptance.</p>
        <h2>Operator approval</h2>
        <p>Publications, outreach, profile replies, website releases and client commitments require an authorized human decision. Users must own or be authorized to manage every connected account and business.</p>
        <h2>Prohibited use</h2>
        <p>Do not use Growth OS for fake reviews, automated spam, link farms, credential bypass, unauthorized scraping, deceptive claims or violations of provider terms.</p>
        <h2>Commercial launch notice</h2>
        <p>Final company identity, governing law, refunds, support and service-level terms must be completed by the operator before public customer enrollment is enabled.</p>
      </article>
    </main>
  );
}
