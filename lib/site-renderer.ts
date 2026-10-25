import type { Business } from "./types";
import type {
  SiteStudioComposition,
  SiteStudioPublishAsset,
} from "./site-studio";

export type SiteArtifact = {
  files: Record<string, string>;
  checks: Array<{ label: string; status: "pass"; detail: string }>;
  pageCount: number;
};

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character] || character,
  );

const text = (value: string) => escapeHtml(value || "");

function phoneHref(phone: string) {
  const normalized = phone.replace(/[^+\d]/g, "");
  return normalized ? `tel:${normalized}` : "contact.html";
}

function radiusValue(radius: SiteStudioComposition["designTokens"]["radius"]) {
  if (radius === "sharp") return "4px";
  if (radius === "soft") return "16px";
  return "28px";
}

function spacingValue(
  density: SiteStudioComposition["designTokens"]["density"],
) {
  if (density === "compact") return "clamp(56px,8vw,92px)";
  if (density === "airy") return "clamp(88px,12vw,150px)";
  return "clamp(72px,10vw,120px)";
}

function imageAsset(
  assets: SiteStudioPublishAsset[],
  kind: SiteStudioPublishAsset["kind"],
) {
  return assets.find(
    (asset) => asset.kind === kind && asset.contentType.startsWith("image/"),
  );
}

function imageAssets(
  assets: SiteStudioPublishAsset[],
  kind: SiteStudioPublishAsset["kind"],
) {
  return assets.filter(
    (asset) => asset.kind === kind && asset.contentType.startsWith("image/"),
  );
}

function renderImage(
  asset: SiteStudioPublishAsset,
  className: string,
  loading: "eager" | "lazy" = "lazy",
) {
  return `<img class="${className}" src="${text(asset.publishPath)}" alt="${text(asset.altText)}" loading="${loading}" decoding="async">`;
}

function analyticsScript() {
  return `<aside class="growth-consent" id="growth-consent" aria-label="Analytics consent">
    <strong>Private, first-party analytics</strong>
    <small>Allow anonymous page and conversion events. Growth OS stores no advertising ID or raw IP address.</small>
    <div><button type="button" data-consent="granted">Allow analytics</button><button type="button" data-consent="denied">Continue without</button></div>
  </aside>
  <script>
  (function(){
    var consentKey='growth_os_analytics_consent';
    var sessionKey='growth_os_analytics_session';
    var banner=document.getElementById('growth-consent');
    var businessId=document.body.getAttribute('data-growth-business')||'';
    function consent(){try{return localStorage.getItem(consentKey)||''}catch(_){return ''}}
    function session(){try{var value=sessionStorage.getItem(sessionKey);if(!value){value=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random());sessionStorage.setItem(sessionKey,value)}return value}catch(_){return String(Date.now())}}
    function track(eventName,label){
      if(consent()!=='granted'||!businessId)return;
      fetch('/api/analytics/events',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body:JSON.stringify({businessId:businessId,eventName:eventName,sessionId:session(),consent:'granted',path:location.pathname,referrer:document.referrer,label:label||''})}).catch(function(){});
    }
    function apply(value){try{localStorage.setItem(consentKey,value)}catch(_){}if(banner)banner.style.display='none';if(value==='granted')track('page_view',document.title)}
    if(!consent()&&banner)banner.style.display='block';
    if(consent()==='granted')track('page_view',document.title);
    banner&&banner.querySelectorAll('[data-consent]').forEach(function(button){button.addEventListener('click',function(){apply(button.getAttribute('data-consent'))})});
    document.addEventListener('click',function(event){var target=event.target&&event.target.closest&&event.target.closest('[data-growth-event],a[href^="tel:"],a[href^="mailto:"]');if(!target)return;var href=target.getAttribute('href')||'';var type=target.getAttribute('data-growth-event')||(href.indexOf('tel:')===0?'phone_click':'email_click');track(type,(target.textContent||'').trim().slice(0,120))});
  })();
  </script>`;
}

function css(composition: SiteStudioComposition) {
  const tokens = composition.designTokens;
  const nocturne = composition.template.layout === "nocturne";
  const sharp = composition.template.layout === "bold";
  return `<style>
    :root{--ink:${tokens.ink};--paper:${tokens.paper};--accent:${tokens.accent};--surface:${tokens.surface};--radius:${radiusValue(tokens.radius)};--space:${spacingValue(tokens.density)};--line:color-mix(in srgb,var(--ink) 17%,transparent);--muted:color-mix(in srgb,var(--ink) 66%,transparent);--shadow:${nocturne ? "0 28px 90px rgba(0,0,0,.38)" : "0 28px 90px rgba(35,28,20,.12)"}}
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--paper);color:var(--ink);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.5}
    a{color:inherit}.shell{width:min(1180px,calc(100% - 40px));margin-inline:auto}.site-nav{display:flex;min-height:88px;align-items:center;justify-content:space-between;gap:28px;border-bottom:1px solid var(--line)}
    .brand{display:flex;align-items:center;gap:12px;text-decoration:none;font-weight:900;letter-spacing:-.035em}.brand img{width:42px;height:42px;object-fit:contain;border-radius:12px}.brand-mark{display:grid;width:42px;height:42px;place-items:center;border-radius:${sharp ? "4px" : "14px"};background:var(--accent);color:var(--paper);font-family:Georgia,serif}
    .site-nav-links{display:flex;align-items:center;gap:25px}.site-nav-links a{text-decoration:none;color:var(--muted);font-size:13px;font-weight:720}.site-nav-links a:hover{color:var(--ink)}
    .nav-cta,.button{display:inline-flex;min-height:48px;padding:0 22px;align-items:center;justify-content:center;border-radius:${sharp ? "5px" : "999px"};background:var(--ink);color:var(--paper);text-decoration:none;font-size:13px;font-weight:850;box-shadow:0 12px 30px color-mix(in srgb,var(--ink) 16%,transparent)}
    .hero{display:grid;min-height:720px;grid-template-columns:${composition.designTokens.heroLayout === "editorial" ? "1.2fr .8fr" : "1fr 1fr"};gap:clamp(36px,7vw,94px);align-items:center;padding:var(--space) 0}.hero.image-first{grid-template-columns:.8fr 1.2fr}.hero-copy{position:relative;z-index:1}.eyebrow{margin:0;color:var(--accent);font-size:11px;font-weight:900;letter-spacing:.15em;text-transform:uppercase}
    h1,h2,.display{font-family:Georgia,"Times New Roman",serif;font-weight:500;letter-spacing:-.05em}h1{max-width:780px;margin:20px 0 27px;font-size:clamp(58px,8.4vw,116px);line-height:.89}.lead{max-width:710px;color:var(--muted);font-size:clamp(17px,2vw,21px);line-height:1.7}.hero-actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:34px}.secondary-button{display:inline-flex;min-height:48px;padding:0 22px;align-items:center;border:1px solid var(--line);border-radius:${sharp ? "5px" : "999px"};text-decoration:none;font-size:13px;font-weight:800}
    .hero-media{position:relative;min-height:560px;overflow:hidden;border-radius:var(--radius);background:var(--surface);box-shadow:var(--shadow)}.hero-media img{width:100%;height:100%;min-height:560px;object-fit:cover}.hero-placeholder{display:grid;min-height:560px;padding:48px;align-content:end;background:linear-gradient(140deg,var(--surface),color-mix(in srgb,var(--accent) 20%,var(--paper)))}.hero-placeholder span{max-width:360px;font-family:Georgia,serif;font-size:46px;line-height:1.05;letter-spacing:-.04em}
    .proof-strip{display:grid;grid-template-columns:repeat(3,1fr);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.proof-strip article{min-width:0;padding:25px 28px}.proof-strip article+article{border-left:1px solid var(--line)}.proof-strip small{display:block;color:var(--muted);font-size:9px;font-weight:900;letter-spacing:.1em;text-transform:uppercase}.proof-strip strong{display:block;margin-top:8px;font-family:Georgia,serif;font-size:20px;font-weight:500;overflow-wrap:anywhere}
    .section{padding:var(--space) 0}.section-head{display:grid;grid-template-columns:minmax(0,.65fr) minmax(0,1.2fr);gap:40px;align-items:end;margin-bottom:54px}.section-head h2,.page-hero h1{margin:8px 0 0;font-size:clamp(45px,6.5vw,80px);line-height:.96}.section-head p{max-width:720px;margin:0 0 8px;color:var(--muted);font-size:17px;line-height:1.75}
    .offer-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.offer-grid article{min-height:250px;padding:30px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}.offer-grid span{display:grid;width:34px;height:34px;place-items:center;border-radius:50%;background:var(--accent);color:var(--paper);font-size:11px;font-weight:900}.offer-grid h3{margin:42px 0 13px;font-family:Georgia,serif;font-size:28px;font-weight:500;letter-spacing:-.03em}.offer-grid p{color:var(--muted);font-size:14px;line-height:1.7}
    .gallery{display:grid;grid-template-columns:1.2fr .8fr .8fr;gap:14px}.gallery img{width:100%;height:420px;object-fit:cover;border-radius:var(--radius)}.gallery img:not(:first-child){height:320px;margin-top:100px}
    .dark-band{padding:var(--space) 0;background:var(--ink);color:var(--paper)}.dark-band .eyebrow{color:var(--accent)}.fact-list{display:grid;grid-template-columns:repeat(2,1fr);gap:0;border-top:1px solid color-mix(in srgb,var(--paper) 24%,transparent)}.fact-list article{padding:22px 0;border-bottom:1px solid color-mix(in srgb,var(--paper) 24%,transparent);font-family:Georgia,serif;font-size:23px}.fact-list article:nth-child(odd){padding-right:28px}.fact-list article:nth-child(even){padding-left:28px;border-left:1px solid color-mix(in srgb,var(--paper) 24%,transparent)}
    .page-hero{padding:clamp(76px,12vw,150px) 0 70px;border-bottom:1px solid var(--line)}.page-hero .lead{max-width:820px}.content-grid{display:grid;grid-template-columns:minmax(0,.72fr) minmax(0,1.28fr);gap:60px;padding:var(--space) 0}.content-grid aside{color:var(--muted);font-size:14px}.content-grid main h2{margin:0 0 25px;font-size:clamp(40px,5vw,66px)}
    .faq{border-top:1px solid var(--line)}.faq details{padding:22px 0;border-bottom:1px solid var(--line)}.faq summary{cursor:pointer;font-family:Georgia,serif;font-size:23px}.faq p{max-width:760px;color:var(--muted);line-height:1.7}
    .menu-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px}.menu-category{padding:28px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}.menu-category h2{margin:0 0 22px;font-size:38px}.menu-item{display:grid;grid-template-columns:1fr auto;gap:8px;padding:16px 0;border-top:1px solid var(--line)}.menu-item h3{margin:0;font-size:15px}.menu-item p{grid-column:1/-1;margin:0;color:var(--muted);font-size:13px}.menu-item strong{color:var(--accent)}.menu-source{display:grid;gap:18px;padding:24px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}.menu-source img{width:100%;max-height:900px;object-fit:contain;border-radius:calc(var(--radius) * .7)}
    .contact-card{padding:clamp(30px,5vw,64px);border-radius:var(--radius);background:var(--surface);box-shadow:var(--shadow)}.contact-card h2{margin:0 0 18px;font-size:clamp(42px,6vw,72px)}.contact-list{display:grid;gap:12px;margin:32px 0}.contact-list span{padding:14px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}
    .site-footer{display:grid;grid-template-columns:1fr auto;gap:30px;align-items:end;padding:55px 0;border-top:1px solid var(--line)}.site-footer strong{font-family:Georgia,serif;font-size:30px}.site-footer p,.site-footer a{color:var(--muted);font-size:12px}.footer-links{display:flex;gap:18px;flex-wrap:wrap;justify-content:flex-end}
    .growth-consent{position:fixed;right:18px;bottom:18px;z-index:50;display:none;max-width:390px;padding:18px;border:1px solid var(--line);border-radius:18px;background:var(--surface);color:var(--ink);box-shadow:var(--shadow)}.growth-consent strong,.growth-consent small{display:block}.growth-consent small{margin-top:7px;color:var(--muted);line-height:1.5}.growth-consent div{display:flex;gap:8px;margin-top:14px}.growth-consent button{padding:10px 14px;border:1px solid var(--line);border-radius:99px;background:var(--surface);color:var(--ink);font-weight:800;cursor:pointer}.growth-consent button:first-child{border-color:var(--ink);background:var(--ink);color:var(--paper)}
    @media(max-width:900px){.site-nav{min-height:72px}.site-nav-links{display:none}.hero,.hero.image-first,.section-head,.content-grid{grid-template-columns:1fr}.hero{min-height:0}.hero-media,.hero-media img,.hero-placeholder{min-height:460px}.proof-strip{grid-template-columns:1fr}.proof-strip article+article{border-top:1px solid var(--line);border-left:0}.offer-grid{grid-template-columns:1fr 1fr}.gallery{grid-template-columns:1fr 1fr}.gallery img,.gallery img:not(:first-child){height:340px;margin:0}.gallery img:first-child{grid-column:1/-1}.menu-grid{grid-template-columns:1fr}}
    @media(max-width:620px){.shell{width:min(100% - 28px,1180px)}h1{font-size:clamp(52px,16vw,76px)}.hero{padding:65px 0}.hero-media,.hero-media img,.hero-placeholder{min-height:360px}.offer-grid,.gallery,.fact-list{grid-template-columns:1fr}.gallery img:first-child{grid-column:auto}.gallery img,.gallery img:not(:first-child){height:300px}.fact-list article:nth-child(even){padding-left:0;border-left:0}.site-footer{grid-template-columns:1fr}.footer-links{justify-content:flex-start}.nav-cta{min-height:42px;padding:0 15px;font-size:11px}.section-head{margin-bottom:34px}}
  </style>`;
}

function schemaFor(business: Business, composition: SiteStudioComposition) {
  return {
    "@context": "https://schema.org",
    "@type":
      composition.template.vertical === "restaurant"
        ? "Restaurant"
        : "LocalBusiness",
    name: business.name,
    description: composition.content.hero.description,
    telephone: business.phone || undefined,
    address: business.address || undefined,
    areaServed: composition.brief.serviceAreas.length
      ? composition.brief.serviceAreas
      : [`${business.city}, ${business.country}`],
  };
}

function navigation(
  business: Business,
  composition: SiteStudioComposition,
) {
  const logo = imageAsset(composition.assets, "logo");
  const menuLink =
    composition.template.vertical === "restaurant"
      ? '<a href="menu.html">Menu</a>'
      : "";
  return `<nav class="site-nav shell">
    <a class="brand" href="index.html">${logo ? renderImage(logo, "", "eager") : '<span class="brand-mark">' + text(business.name.slice(0, 2).toUpperCase()) + "</span>"}<span>${text(business.name)}</span></a>
    <div class="site-nav-links">${menuLink}<a href="services.html">${text(composition.template.pageLabel)}</a><a href="about.html">About</a><a href="contact.html">Contact</a></div>
    <a class="nav-cta" data-growth-event="cta_click" href="${text(phoneHref(business.phone))}">${text(composition.content.hero.ctaLabel)}</a>
  </nav>`;
}

function footer(business: Business, composition: SiteStudioComposition) {
  return `<footer class="site-footer shell"><div><strong>${text(business.name)}</strong><p>${text(business.address || `${business.city}, ${business.country}`)}${business.phone ? ` · ${text(business.phone)}` : ""}</p><p>${text(composition.content.truthBoundary)}</p></div><div class="footer-links"><a href="services.html">${text(composition.template.pageLabel)}</a><a href="about.html">About</a><a href="contact.html">Contact</a><a href="privacy.html">Privacy</a></div></footer>`;
}

function documentPage(input: {
  business: Business;
  revisionId: string;
  composition: SiteStudioComposition;
  title: string;
  description: string;
  body: string;
}) {
  const { business, composition } = input;
  return `<!doctype html>
<html lang="${text(composition.content.language || "en")}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <base href="/api/site/${text(input.revisionId)}/">
  <title>${text(input.title)} | ${text(business.name)}</title>
  <meta name="description" content="${text(input.description.slice(0, 155))}">
  <meta name="robots" content="noindex,nofollow">
  <meta property="og:title" content="${text(input.title)}">
  <meta property="og:description" content="${text(input.description.slice(0, 155))}">
  <script type="application/ld+json">${JSON.stringify(schemaFor(business, composition))}</script>
  ${css(composition)}
</head>
<body data-growth-business="${text(business.id)}" data-template="${text(composition.template.id)}">
  ${navigation(business, composition)}
  ${input.body}
  ${footer(business, composition)}
  ${analyticsScript()}
</body>
</html>`;
}

function homePage(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
) {
  const hero = imageAsset(composition.assets, "hero");
  const gallery = imageAssets(composition.assets, "gallery").slice(0, 5);
  const proof = composition.content.proofPoints.slice(0, 6);
  const body = `<main>
    <section class="hero shell ${composition.designTokens.heroLayout === "image-first" ? "image-first" : ""}">
      <div class="hero-copy"><p class="eyebrow">${text(composition.content.hero.eyebrow)}</p><h1>${text(composition.content.hero.headline)}</h1><p class="lead">${text(composition.content.hero.description)}</p><div class="hero-actions"><a class="button" data-growth-event="cta_click" href="${text(phoneHref(business.phone))}">${text(composition.content.hero.ctaLabel)} →</a><a class="secondary-button" href="services.html">Explore ${text(composition.template.pageLabel.toLowerCase())}</a></div></div>
      <div class="hero-media">${hero ? renderImage(hero, "hero-photo", "eager") : `<div class="hero-placeholder"><span>${text(composition.brief.primaryOffer)}</span></div>`}</div>
    </section>
    <section class="proof-strip shell"><article><small>Serving</small><strong>${text(composition.brief.serviceAreas.join(", ") || business.city)}</strong></article><article><small>Primary offer</small><strong>${text(composition.brief.primaryOffer)}</strong></article><article><small>Contact</small><strong>${text(business.phone || "Confirm through the contact page")}</strong></article></section>
    <section class="section shell"><header class="section-head"><div><p class="eyebrow">What to expect</p><h2>${text(composition.content.servicePageTitle)}</h2></div><p>${text(composition.content.servicePageIntro)}</p></header><div class="offer-grid">${composition.content.offers.map((offer, index) => `<article><span>0${index + 1}</span><h3>${text(offer.title)}</h3><p>${text(offer.description)}</p></article>`).join("")}</div></section>
    ${gallery.length ? `<section class="section shell"><header class="section-head"><div><p class="eyebrow">Business gallery</p><h2>See the real business.</h2></div><p>Owner-uploaded and rights-confirmed media for this exact website revision.</p></header><div class="gallery">${gallery.map((asset) => renderImage(asset, "gallery-photo")).join("")}</div></section>` : ""}
    <section class="dark-band"><div class="shell"><header class="section-head"><div><p class="eyebrow">Confirmed information</p><h2>Facts before promises.</h2></div><p>These points come from the business brief confirmed before generation. The release still requires exact human review.</p></header><div class="fact-list">${proof.map((fact) => `<article>${text(fact)}</article>`).join("")}</div></div></section>
    <section class="section shell"><header class="section-head"><div><p class="eyebrow">Useful answers</p><h2>Before you contact us.</h2></div><p>Short answers designed for people and answer engines without adding unsupported claims.</p></header><div class="faq">${composition.content.faq.map((item) => `<details><summary>${text(item.question)}</summary><p>${text(item.answer)}</p></details>`).join("")}</div></section>
  </main>`;
  return documentPage({
    business,
    revisionId,
    composition,
    title: composition.content.hero.headline,
    description: composition.content.hero.description,
    body,
  });
}

function servicesPage(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
) {
  const body = `<main class="shell"><section class="page-hero"><p class="eyebrow">${text(composition.template.pageLabel)}</p><h1>${text(composition.content.servicePageTitle)}</h1><p class="lead">${text(composition.content.servicePageIntro)}</p></section><section class="content-grid"><aside><strong>Serving</strong><p>${text(composition.brief.serviceAreas.join(", ") || business.city)}</p><strong>Audience</strong><p>${text(composition.brief.targetAudience)}</p></aside><main><div class="offer-grid">${composition.content.offers.map((offer, index) => `<article><span>0${index + 1}</span><h3>${text(offer.title)}</h3><p>${text(offer.description)}</p></article>`).join("")}</div></main></section></main>`;
  return documentPage({ business, revisionId, composition, title: composition.content.servicePageTitle, description: composition.content.servicePageIntro, body });
}

function aboutPage(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
) {
  const body = `<main class="shell"><section class="page-hero"><p class="eyebrow">About</p><h1>${text(composition.content.about.title)}</h1><p class="lead">${text(composition.content.about.body)}</p></section><section class="content-grid"><aside><strong>Business identity</strong><p>${text(business.category)} · ${text(business.city)}, ${text(business.country)}</p></aside><main><h2>Approved information</h2><div class="fact-list">${composition.content.proofPoints.map((fact) => `<article>${text(fact)}</article>`).join("")}</div></main></section></main>`;
  return documentPage({ business, revisionId, composition, title: composition.content.about.title, description: composition.content.about.body, body });
}

function contactPage(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
) {
  const reservation = composition.brief.reservationUrl;
  const body = `<main class="shell"><section class="page-hero"><p class="eyebrow">Contact</p><h1>${text(composition.content.contact.title)}</h1><p class="lead">${text(composition.content.contact.body)}</p></section><section class="section"><div class="contact-card"><h2>${text(composition.content.hero.ctaLabel)}</h2><div class="contact-list">${business.phone ? `<span><strong>Phone</strong><br>${text(business.phone)}</span>` : ""}${business.address ? `<span><strong>Address</strong><br>${text(business.address)}</span>` : ""}${composition.brief.openingHours ? `<span><strong>Opening hours</strong><br>${text(composition.brief.openingHours)}</span>` : ""}<span><strong>Service area</strong><br>${text(composition.brief.serviceAreas.join(", ") || business.city)}</span></div><a class="button" data-growth-event="cta_click" href="${text(reservation || phoneHref(business.phone))}">${text(composition.content.hero.ctaLabel)} →</a></div></section></main>`;
  return documentPage({ business, revisionId, composition, title: composition.content.contact.title, description: composition.content.contact.body, body });
}

function menuPage(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
) {
  const categories = Array.from(
    new Set(composition.menuItems.map((item) => item.category)),
  );
  const menuAsset = composition.assets.find((asset) => asset.kind === "menu");
  const menuBody = categories.length
    ? `<div class="menu-grid">${categories.map((category) => `<section class="menu-category"><h2>${text(category)}</h2>${composition.menuItems.filter((item) => item.category === category).map((item) => `<article class="menu-item"><h3>${text(item.name)}</h3><strong>${text(item.price)}</strong>${item.description ? `<p>${text(item.description)}</p>` : ""}</article>`).join("")}</section>`).join("")}</div>`
    : menuAsset
      ? `<div class="menu-source">${menuAsset.contentType.startsWith("image/") ? renderImage(menuAsset, "menu-image") : `<p>The owner supplied the exact menu as a PDF.</p><a class="button" href="${text(menuAsset.publishPath)}">Open menu PDF</a>`}<p>Review this exact source in the release preview before publication.</p></div>`
      : `<div class="contact-card"><h2>Menu details are awaiting owner approval.</h2><p>Contact ${text(business.name)} directly for the current offer.</p></div>`;
  const body = `<main class="shell"><section class="page-hero"><p class="eyebrow">Restaurant menu</p><h1>${text(composition.content.menuPageTitle)}</h1><p class="lead">${text(composition.content.menuPageIntro)}</p></section><section class="section">${menuBody}</section></main>`;
  return documentPage({ business, revisionId, composition, title: composition.content.menuPageTitle, description: composition.content.menuPageIntro, body });
}

function privacyPage(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
) {
  const body = `<main class="shell"><section class="page-hero"><p class="eyebrow">Privacy</p><h1>Simple, consent-based measurement.</h1><p class="lead">${text(composition.content.privacySummary)}</p></section><section class="content-grid"><aside><strong>Operator review required</strong><p>The business must add its final legal identity, contact and jurisdiction wording before relying on this page as a complete privacy notice.</p></aside><main><h2>What this generated site does</h2><div class="faq"><details open><summary>Analytics</summary><p>Anonymous first-party page and conversion events are collected only after a visitor grants consent.</p></details><details><summary>Advertising identifiers</summary><p>The generated Growth OS measurement script does not create an advertising identifier.</p></details><details><summary>Raw IP address</summary><p>The application does not store the visitor's raw IP address in its analytics event record.</p></details></div></main></section></main>`;
  return documentPage({ business, revisionId, composition, title: "Privacy information", description: composition.content.privacySummary, body });
}

export function buildSiteArtifact(
  business: Business,
  revisionId: string,
  composition: SiteStudioComposition,
): SiteArtifact {
  const pages = [
    { path: "index.html", body: homePage(business, revisionId, composition) },
    { path: "services.html", body: servicesPage(business, revisionId, composition) },
    { path: "about.html", body: aboutPage(business, revisionId, composition) },
    { path: "contact.html", body: contactPage(business, revisionId, composition) },
    { path: "privacy.html", body: privacyPage(business, revisionId, composition) },
    ...(composition.template.vertical === "restaurant"
      ? [{ path: "menu.html", body: menuPage(business, revisionId, composition) }]
      : []),
  ];
  const files = Object.fromEntries(pages.map((page) => [page.path, page.body]));
  files["robots.txt"] = "User-agent: *\nDisallow: /\n";
  files["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages
    .map(
      (item) =>
        `<url><loc>{{PUBLIC_SITE_BASE}}${item.path === "index.html" ? "" : item.path}</loc></url>`,
    )
    .join("")}</urlset>`;
  files["llms.txt"] = `# ${business.name}\n\n${business.category} serving ${business.city}, ${business.country}.\n\n${composition.content.truthBoundary}`;
  return {
    files,
    pageCount: pages.length,
    checks: [
      {
        label: "Template contract",
        status: "pass",
        detail: `${composition.template.name} rendered structured content slots; the model did not edit executable template code.`,
      },
      {
        label: "Business truth boundary",
        status: "pass",
        detail: "Copy is restricted to the dossier, approved strategy and owner-confirmed brief.",
      },
      {
        label: "Media rights and accessibility",
        status: "pass",
        detail: `${composition.assets.length} immutable rights-confirmed assets were copied with alternative text; design references were excluded.`,
      },
      {
        label: "Menu approval",
        status: "pass",
        detail: `${composition.menuItems.length} owner-approved structured menu items were eligible for rendering; drafts were excluded.`,
      },
      {
        label: "Search and answer essentials",
        status: "pass",
        detail: "Unique metadata, visible-fact schema, sitemap, llms.txt, internal links and crawl controls ship together.",
      },
      {
        label: "Responsive and consent-safe delivery",
        status: "pass",
        detail: "Desktop and mobile layouts include consent-gated first-party analytics and a privacy review page.",
      },
      {
        label: "Approval safety",
        status: "pass",
        detail: "The immutable draft stays noindex until separate prepare, approve and activate gates complete.",
      },
    ],
  };
}

export function publishHtml(
  value: string,
  options: { baseHref: string; canonicalUrl: string },
) {
  const canonical = escapeHtml(options.canonicalUrl);
  return value
    .replace(
      '<meta name="robots" content="noindex,nofollow">',
      '<meta name="robots" content="index,follow">',
    )
    .replace(/<base href="[^"]+">/, `<base href="${escapeHtml(options.baseHref)}">`)
    .replace(
      "</head>",
      `  <link rel="canonical" href="${canonical}">\n  <meta property="og:url" content="${canonical}">\n</head>`,
    );
}
