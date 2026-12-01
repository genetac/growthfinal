'use client';
import { useEffect, useRef, useState } from 'react';
import { useBotCheck } from '../ui/bot-check';
import Link from 'next/link';
import {quoteMoney,displayExchangeNote} from '@/lib/price-display';
import {PlanCatalogue} from './plan-catalogue';
import {ModuleExplorer,SuggestedPlans} from './module-explorer';
import {ProjectStatusPanel} from '../project/project-status';
import {ArchitectureMap} from '../ui/architecture-map';
import {projectArchitecture} from '@/lib/project-architecture';
import {DeliveryTerms} from './delivery-terms';
import {DeliveryOverview,ModuleGuidance} from './delivery-overview';
import {normalizeModuleChoices,defaultModuleChoices,categoryFirst,type ModuleChoices} from '@/lib/module-presentation';
import { WorkspaceIcon as Icon } from '../ui/workspace-icon';
import { welcomePrice, welcomeEstimate, welcomeRoadmap, recommendedWelcomeCart, toggleWelcomeCart, validateWelcomeCart, welcomeServiceTerms,welcomePaymentSchedule, type WelcomeOffer, type WelcomeBusiness } from '@/lib/welcome-catalog';
import {readModuleLocation,moduleLocationHref} from '@/lib/module-navigation';
import { browserRequestId } from '@/lib/browser-request-id';
import {normalizeModuleDraft} from '@/lib/module-workspace';
const storageKey = 'growth-os-welcome-cart-v1';
type Receipt = {
    reference: string;
    projectStatusToken?: string;
    uploadTicket?: string;
    uploadAvailable?: boolean;
    error?: string;
};
export function WelcomeExperience({ offers, catalogHash, token, live }: {
    offers: WelcomeOffer[];
    catalogHash: string;
    token: string;
    live: boolean;
}) {
    const [hydrated, setHydrated] = useState(false);
    const bot = useBotCheck();
    const [workspaceTab,setWorkspaceTab]=useState<'explore'|'details'|'plan'|'support'|'contract'>('support');
    const [explorationOpen,setExplorationOpen]=useState(false);
    const [contractLanguage,setContractLanguage]=useState<'en'|'lt'>('en');
    function exploreCategory(category:string){previewModule(categoryFirst[category]||'website');}
    function previewModule(id:string){setExample(id);setExplorationOpen(true);setWorkspaceTab('explore');history.pushState({},'',moduleLocationHref(location.href,id));}
    const [moduleChoices,setModuleChoices]=useState<ModuleChoices>(defaultModuleChoices);
    const [cart, setCart] = useState<string[]>([]), [example, setExample] = useState('website'), [collapsed, setCollapsed] = useState(true), [business, setBusiness] = useState<WelcomeBusiness>({ name: '', website: '', category: '', city: '', country: 'Lithuania' }), [roadmapOpen, setRoadmapOpen] = useState('discover'), [showRoadmap, setShowRoadmap] = useState(false), [requestOpen, setRequestOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [receipt, setReceipt] = useState<Receipt | null>(null), [uncertain, setUncertain] = useState(false), [file, setFile] = useState<File | null>(null), [uploadState, setUploadState] = useState('');
    useEffect(()=>{const restore=()=>{const route=readModuleLocation(location.href);if(route&&offers.some(o=>o.key===route.id&&!o.bundle)){setExample(route.id);setExplorationOpen(true);setWorkspaceTab('explore');}else{const section=new URLSearchParams(location.hash.slice(1)).get('welcome');if(['support','contract','details','plan'].includes(section||''))setWorkspaceTab(section as 'support'|'contract'|'details'|'plan');else if(!location.hash){setExplorationOpen(false);setWorkspaceTab('support');}}};restore();window.addEventListener('popstate',restore);window.addEventListener('hashchange',restore);return()=>{window.removeEventListener('popstate',restore);window.removeEventListener('hashchange',restore);};},[offers]);
    function openWorkspace(id:'support'|'contract'|'explore'|'details'|'plan'){setWorkspaceTab(id);if(id!=='explore'){history.pushState({},'',location.pathname+location.search+'#'+new URLSearchParams({welcome:id}));}}
    const pending = useRef(''), requestKey = useRef(''), requestForm = useRef<HTMLFormElement>(null);
    useEffect(() => { let disposed = false; queueMicrotask(() => { if (disposed)
        return; try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        const fromMap=new URL(location.href).searchParams.get('fromMap')==='1';
        if(fromMap){
            const draft=normalizeModuleDraft(JSON.parse(sessionStorage.getItem('growth-module-map-v1')||'[]'));
            const keys=draft.filter(id=>offers.some(offer=>offer.key===id&&!offer.bundle&&offer.enabled));
            try{if(keys.length){validateWelcomeCart(keys,offers);setCart(keys);setWorkspaceTab('plan');setShowRoadmap(true);setNotice('Your module map selection is ready for scope and pricing review. Required foundations are included by the catalog.');}}
            catch{setNotice('Your map contains more scope than one standard request can accept. Keep the complete map export and review a starting bundle or up to 12 scope lines here. Your map selection is preserved.');}
            const url=new URL(location.href);url.searchParams.delete('fromMap');history.replaceState({},'',url.pathname+url.search+url.hash);
        }
        if (!fromMap && saved && saved.expiresAt > Date.now() && saved.catalogHash === catalogHash && Array.isArray(saved.keys)) {
            const keys = saved.keys.filter((k: unknown): k is string => typeof k === 'string' && offers.some(o => o.key === k && o.enabled));
            if (keys.length) {
                validateWelcomeCart(keys, offers);
                setCart(keys);if(saved.moduleChoices)setModuleChoices(normalizeModuleChoices(saved.moduleChoices));
            }
        }
    }
    catch { } setCollapsed(true); setHydrated(true); }); return () => { disposed = true; }; }, [offers, catalogHash]);
    useEffect(() => { if (!hydrated)
        return; try {
        sessionStorage.setItem(storageKey, JSON.stringify({ keys:cart,moduleChoices,catalogHash, expiresAt: Date.now() + 86400000 }));
    }
    catch { } }, [cart,moduleChoices,catalogHash,hydrated]);
    const chosen = cart.map(key => offers.find(o => o.key === key)).filter((o): o is WelcomeOffer => !!o), totals = welcomeEstimate(chosen), roadmap = welcomeRoadmap(business, chosen);
    const detailsReady = Boolean(business.name.trim() && business.category.trim() && business.city.trim() && business.country.trim());
    function update(field: keyof WelcomeBusiness, value: string) { setBusiness(old => ({ ...old, [field]: value })); }
    function toggle(key: string) { if (busy || uncertain || receipt)
        return; setError(''); try {
        setCart(toggleWelcomeCart(cart, key, offers));
        setNotice('Your plan is updated. Review the full selection in the side panel.');
    }
    catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Selection needs review.');
    } }
    function recommend() { if (!detailsReady) {
        setError('Add your business name, type, city and country first.');
        document.getElementById('business-name')?.focus();
        return;
    } const keys = recommendedWelcomeCart(business.category, offers); setCart(keys); setShowRoadmap(true); setNotice('Suggested from your details. A professional will verify the business, evidence and exact scope.'); setWorkspaceTab('plan'); }
    function openRequest() { setError(''); if (!chosen.length) {
        setError('Choose a starting plan or service first.');
        return;
    } if (!detailsReady) {
        setWorkspaceTab('details');setError('Complete the business details so we can personalize your request.');
        return;
    } setRequestOpen(true);setWorkspaceTab('details');setShowRoadmap(true); }
    function downloadRoadmap() { const url = URL.createObjectURL(new Blob([JSON.stringify({roadmap,selected:chosen,moduleChoices,paymentSchedule:welcomePaymentSchedule(chosen),estimate:totals,terms: welcomeServiceTerms }, null, 2)], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = 'my-business-roadmap.json'; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
    async function upload(ticket: string) { if (!file)
        return; setUploadState('Uploading your private review file…'); const response = await fetch('/api/welcome-upload', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'x-welcome-upload-ticket': ticket, 'x-welcome-upload-name': encodeURIComponent(file.name) }, body: file, signal: AbortSignal.timeout(90000) }), payload = await response.json() as {
        error?: string;
    }; if (!response.ok)
        throw Error(payload.error || 'The source archive needs attention.'); setUploadState(file.name + ' received for private professional review. No code was executed.'); }
    async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); if (busy || !live)
        return; setBusy(true); setError(''); const data = new FormData(event.currentTarget); requestKey.current ||= 'welcome:' + browserRequestId(); try {
        pending.current ||= JSON.stringify({ ...business, businessName: business.name, token,catalogHash,cart,moduleChoices,idempotencyKey: requestKey.current, contactName: data.get('contactName'), contactEmail: data.get('contactEmail'), contactPhone: data.get('contactPhone'), note: data.get('note'), company: data.get('company'), consent: data.get('consent') === 'on', archiveRequested: Boolean(file), archiveConsent: data.get('archiveConsent') === 'on' });
        const response = await fetch('/api/welcome-intake', { method: 'POST', headers: { 'Content-Type': 'application/json', ...bot.headers() }, body: pending.current, signal: AbortSignal.timeout(60000) }), body = await response.json() as Receipt;
        if (!response.ok) {
            if (response.status < 500) {
                pending.current = '';
                setUncertain(false);
            }
            throw Error(body.error || 'Your receipt is not confirmed.');
        }
        if (!body.reference)
            throw Error('Your receipt is not confirmed.');
        setReceipt(body);
        setUncertain(false);
        try {
            sessionStorage.removeItem(storageKey);
        }
        catch { }
        if (file) {
            if (body.uploadTicket)
                try {
                    await upload(body.uploadTicket);
                }
                catch (cause) {
                    setUploadState((cause instanceof Error ? cause.message : 'Upload needs attention.') + ' Your project request remains recorded. You can retry the same file below.');
                }
            else
                setUploadState('Your project is recorded. Private archive storage needs operator setup; the team will arrange a secure transfer.');
        }
    }
    catch (cause) {
        if (pending.current)
            setUncertain(true);
        setError(cause instanceof Error ? cause.message : 'Request needs attention.');
    }
    finally {
        setBusy(false);
        bot.reset();
    } }
    const partner=offers.find(o=>o.key==='plan-partner');
    return <main className={'we-site me-site'+(!collapsed?' me-cart-open':'')}><header className="we-header"><Link href="/welcome" className="so-brand" aria-label="Growth OS welcome"><span className="so-logo">G<small>↗</small></span><strong>growth<span>os</span></strong></Link><nav aria-label="Welcome workspace">{([['support','Delivery & support'],['contract','30-day agreement'],['explore','Choose modules'],['details','Your business'],['plan','Your roadmap']] as const).map(([id,label])=><button key={id} aria-current={workspaceTab===id?'page':undefined} onClick={()=>openWorkspace(id)}>{label}</button>)}</nav><Link className="we-admin-link" href="/admin?view=projects">Admin ↗</Link><button className="we-button small dark" onClick={()=>setCollapsed(!collapsed)}>Your selection <span>{chosen.length}</span><Icon name="plan" size={16}/></button></header><div className="me-content"><div className="me-page-intro"><div><p className="we-eyebrow">ONE BUSINESS. CONNECTED CAPABILITIES.</p><h1>{workspaceTab==='explore'?'A little guidance. The right choices.':workspaceTab==='details'?'Tell us about your business.':workspaceTab==='plan'?'Your choices. One connected roadmap.':workspaceTab==='contract'?'Know how your project will be delivered.':'Delivery, handover and support.'}</h1><p>A clear service, an agreed scope and a guided way to choose what your business needs.</p></div><span><i/>Professional review<br/><small>Node.js / PHP foundations · custom integrations</small></span></div>
    {workspaceTab==='explore'&&<><details className="pc-explore-fold"><summary>Compare five plan levels & Broader kit</summary><PlanCatalogue offers={offers} chosen={chosen} onToggle={toggle} onModule={previewModule} disabled={busy||uncertain||!!receipt}/></details>{!explorationOpen?<ModuleGuidance onChoose={exploreCategory}/>:<><div className="dg-guide-toolbar"><span>Choose a module, preview it, then decide whether it fits.</span><button className="we-text-button" onClick={()=>setExplorationOpen(false)}>Change your starting goal ↗</button></div><ModuleExplorer offers={offers} chosen={chosen} selectedKey={example||'website'} onSelect={setExample} onToggle={toggle} disabled={busy||uncertain||!!receipt} choices={moduleChoices} onChoices={v=>{if(!busy&&!uncertain&&!receipt)setModuleChoices(v);}}/><details className="dg-optional-plans"><summary>Optional starting plans & individual price list</summary><SuggestedPlans offers={offers} chosen={chosen} onToggle={toggle} disabled={busy||uncertain||!!receipt}/></details></>}</>}
    {workspaceTab==='details'&&<div className="me-details-panel"><section id="start" className="we-business-brief"><div><p className="we-eyebrow">LET’S MAKE IT RELEVANT</p><h2>Start with<br /><em>your business.</em></h2><p>A business name or website is the starting point. Add its type and location so the proposed roadmap fits your market.</p><small>Suggestions use your details. Verified research happens in the professional workspace after identity confirmation.</small></div><form onSubmit={e => { e.preventDefault(); recommend(); }}><fieldset disabled={busy || uncertain || !!receipt}><div className="we-fields"><label>Business name<input id="business-name" required maxLength={200} value={business.name} onChange={e => update('name', e.target.value)} placeholder="Your business name"/></label><label>Website, if you have one<input maxLength={500} value={business.website} onChange={e => update('website', e.target.value)} placeholder="example.com"/></label><label>Business type<input required maxLength={160} value={business.category} onChange={e => update('category', e.target.value)} placeholder="Restaurant, salon, repair service…"/></label><label>City / service area<input required maxLength={120} value={business.city} onChange={e => update('city', e.target.value)} placeholder="e.g. Kaunas"/></label><label className="we-country">Country<input required maxLength={80} value={business.country} onChange={e => update('country', e.target.value)}/></label></div><button className="we-button dark" type="submit">Suggest my roadmap<Icon name="arrow" size={17}/></button><p>Already know what you need? Build your own selection below.</p></fieldset></form></section>
 {requestOpen && <section className="we-request" id="register-project">{receipt ? <div className="we-confirmation" role="status"><span><Icon name="check" size={30}/></span><p className="we-eyebrow">YOUR REQUEST IS REGISTERED</p><h2>We have your plan.</h2><p>Reference <strong>{receipt.reference}</strong></p>{receipt.projectStatusToken&&<><a className="we-button light small" href={'/project?'+new URLSearchParams({access:receipt.projectStatusToken})} target="_blank" rel="noopener noreferrer">Open my private project status ↗</a><ProjectStatusPanel token={receipt.projectStatusToken} compact/></>}<p>{welcomeServiceTerms.callback}</p><p>Your selected services and declared details are in the agency inbox. Your professional will verify the scope before implementation.</p>{uploadState && <p>{uploadState}</p>}{file && receipt.uploadTicket && !busy && <button className="we-button light" type="button" onClick={() => { setBusy(true); void upload(receipt.uploadTicket!).catch(e => setUploadState(e.message)).finally(() => setBusy(false)); }}>Retry the same source file</button>}<small>No payment has been taken. This registers a review request, not a customer account or launch approval.</small></div> : <form ref={requestForm} onSubmit={e => void submit(e)}><p className="we-eyebrow">ONE REQUEST. A REAL CONVERSATION.</p><h2>Let’s take it<br /><em>from here.</em></h2><p>{welcomeServiceTerms.callback}</p>{!live && <p className="we-preview-note">This is a pricing preview. Activate the reviewed offer profile in the internal admin before receiving customer requests.</p>}<fieldset disabled={busy || uncertain}><div className="we-fields"><label>Your name<input name="contactName" required maxLength={160} autoComplete="name"/></label><label>Email<input name="contactEmail" type="email" required maxLength={254} autoComplete="email"/></label><label>Phone (optional)<input name="contactPhone" type="tel" maxLength={80} autoComplete="tel"/></label><label className="we-wide">What would you like to change or add?<textarea name="note" maxLength={1800} rows={3}/></label></div><div className="we-upload"><div><Icon name="website" size={25}/><strong>Already have a website project?</strong><p>Attach ZIP or RAR up to 8 MiB for a private professional audit.</p></div><label className="we-button light">{file ? file.name : 'Choose source archive'}<input type="file" accept=".zip,.rar" onChange={e => { const next = e.target.files?.[0]; if (next && next.size > 8388608) {
        setError('Choose a file up to 8 MiB.');
        e.target.value = '';
        return;
    } setFile(next || null); }}/></label>{file && <button type="button" className="we-text-button" onClick={() => setFile(null)}>Remove file</button>}<small>{welcomeServiceTerms.archive}</small>{file && <label className="we-check"><input type="checkbox" name="archiveConsent" required/><span>I may share this source for review and have removed credentials, customer records and databases. The private review copy is available for up to 30 days.</span></label>}</div><label className="we-honeypot" aria-hidden="true">Company website<input name="company" tabIndex={-1} autoComplete="off"/></label><label className="we-check"><input name="consent" type="checkbox" required/><span>I agree that the agency may use these details and selections to review my request and contact me. I understand that the final scope, price and delivery date require professional confirmation.</span></label></fieldset>{bot.widget}{uncertain && <p className="we-preview-note">Your receipt is not yet confirmed. Your submitted choices are held while you retry the same request.</p>}<button className="we-button dark" type="submit" disabled={!live || busy || !chosen.length || !bot.ready}>{busy ? 'Recording your project…' : uncertain ? 'Retry the same request' : 'Register my project'}<Icon name="arrow" size={17}/></button><small>Payment, connected-account access and production launch are agreed separately.</small></form>}</section>}
</div>}
    {workspaceTab==='plan'&&<div className="me-plan-panel"><section id="your-roadmap" className="we-section we-roadmap"><div className="we-section-head"><div><p className="we-eyebrow">YOUR SELECTIONS, CONNECTED</p><h2>{business.name ? business.name + '’s' : 'Your'}<br /><em>starting roadmap.</em></h2></div><button className="we-button light" onClick={() => { setShowRoadmap(true); downloadRoadmap(); }} disabled={!chosen.length}>Download my proposal<Icon name="download" size={16}/></button></div>{chosen.length ? <><p>{roadmap.boundary}</p><div className="we-roadmap-grid">{roadmap.stages.map((s, i) => <article className={roadmapOpen === s.id ? 'open' : ''} key={s.id}><button onClick={() => { setRoadmapOpen(s.id); setShowRoadmap(true); }} aria-expanded={showRoadmap && roadmapOpen === s.id}><span>0{i + 1}</span><strong>{s.title}</strong><small>{s.selected.length} areas</small><Icon name="plus" size={16}/></button>{showRoadmap && roadmapOpen === s.id && <div><ul>{s.selected.length ? s.selected.map(item => <li key={item.id}><button onClick={() => { previewModule(item.id); }}>{item.title}{item.dependency ? ' · dependency' : ''} ↗</button></li>) : <li>Confirm whether this stage belongs in your final scope.</li>}</ul><p><strong>Review gate:</strong> {s.gate}</p></div>}</article>)}</div></> : <p className="we-empty">Choose a starting plan or services to reveal the proposed roadmap.</p>}</section>
 {chosen.length>0&&<details className="customer-architecture"><summary>See how your selected areas connect</summary><p>This is a proposed scope map. Select an area for its details; connections and installation require review.</p><ArchitectureMap model={projectArchitecture(chosen.map(o=>({solutionIds:o.solutionIds,includedFoundationIds:o.includedFoundationIds||[]})))} businessName={business.name} audience="customer" onReview={previewModule}/></details>}<div className="me-plan-choices"><h3>Requested implementation preferences</h3><p>Voice: {moduleChoices.voicePath==='managed'?'Managed platform':'Custom application'} · Content: {moduleChoices.articleLanguages.join(', ')} · Measurement: {moduleChoices.measurement.join(', ')||'Not selected'}</p><small>Preferences apply only to matching selected modules. Accounts and execution need separate review.</small></div><div className="we-actions"><button className="we-button dark" disabled={!chosen.length} onClick={openRequest}>Continue with my business<Icon name="arrow" size={16}/></button><button className="we-button light" onClick={()=>setWorkspaceTab('explore')}>Edit module choices</button></div></div>}
    {workspaceTab==='support'&&<><DeliveryOverview partner={partner} onSelect={()=>partner&&toggle(partner.key)} selected={cart.includes('plan-partner')} disabled={busy||uncertain||!!receipt} onContract={language=>{setContractLanguage(language);setWorkspaceTab('contract');}} onExplore={exploreCategory}/><PlanCatalogue offers={offers} chosen={chosen} onToggle={toggle} onModule={previewModule} disabled={busy||uncertain||!!receipt}/></>}
    {workspaceTab==='contract'&&<DeliveryTerms partner={partner} chosen={chosen} initialLanguage={contractLanguage} onExplore={()=>{setExplorationOpen(false);setWorkspaceTab('explore');}}/>}
    <footer className="me-footer"><span>Explore → agree scope → build → verify → hand over</span><Link href="/admin">Operator sign-in ↗</Link></footer></div><aside className={'we-cart' + (collapsed ? ' minimized' : '')} aria-label="Your selected services"><button className="we-cart-heading" type="button" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed}><span><Icon name="plan" size={20}/><strong>Your plan</strong><small>{chosen.length}</small></span><span>{collapsed ? 'Expand +' : 'Minimize −'}</span></button>{!collapsed && <><div className="we-cart-intro">{chosen.length ? 'Every selection, in one place.' : 'Build a plan around your business.'}<small>{chosen.length ? 'Starting estimates · final scope reviewed' : 'Choose a recommended start or add services.'}</small></div><div className="we-cart-items">{chosen.map(o => <article key={o.key}><div><button className="we-cart-name" onClick={() => { if(o.bundle)setWorkspaceTab('plan');else previewModule(o.key);setCollapsed(true); }}>{o.name}<span>See example ↗</span></button><button type="button" className="we-remove" aria-label={'Remove ' + o.name} disabled={busy || uncertain || !!receipt} onClick={() => toggle(o.key)}>×</button></div><strong>{welcomePrice(o)}</strong><small>{o.availability === 'review-first' ? 'Professional review included' : o.availability === 'custom-project' ? 'Custom setup · usually 1–2 weeks' : 'Individual scope review'}</small></article>)}{!chosen.length && <div className="we-cart-empty"><Icon name="plan" size={35}/><p>Your next useful improvement<br />starts with a choice.</p></div>}</div><div className="we-cart-total">{totals.map(t => <div key={t.currency + t.cadence}><span>{t.cadence === 'monthly' ? 'Monthly support' : 'One-time work'}</span><strong>{t.amount ? quoteMoney(t.amount,t.currency) + '+' : t.quoted ? 'Quote required' : '—'}</strong>{t.quoted > 0 && <small>+ {t.quoted} individually quoted {t.quoted === 1 ? 'item' : 'items'}</small>}</div>)}<p>50% before work, 50% after acceptance. Providers and monthly services are separate.</p><small>{displayExchangeNote}</small></div><div className="we-cart-actions"><button className="we-button dark" disabled={!chosen.length || busy || !!receipt} onClick={openRequest}>Continue with my plan<Icon name="arrow" size={17}/></button><button className="we-text-button" disabled={!chosen.length} onClick={() => { setShowRoadmap(true);setWorkspaceTab('plan');setCollapsed(true); }}>See my proposed roadmap ↓</button><small>Up to 12 selections · review before implementation</small></div></>}</aside>
{(error||notice)&&<div className={'we-message'+(error?' error':'')} role={error?'alert':'status'}><span>{error||notice}</span><button aria-label="Dismiss message" onClick={()=>{setError('');setNotice('');}}>×</button></div>}</main>;
}
