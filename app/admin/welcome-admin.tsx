'use client';
import {PresetQualificationEditor} from './preset-qualification-editor';
import {requiresPresetQualification} from '@/lib/preset-qualification';
import {AlmaKitReadiness} from './alma-kit-readiness';
import type {AlmaReviewReference} from '@/lib/alma-review-reference';
import { useCallback, useEffect, useState } from 'react';
import { welcomeStages, welcomePrice, welcomeServiceTerms, type WelcomeOffer } from '@/lib/welcome-catalog';
import { WorkspaceIcon as Icon } from '../ui/workspace-icon';
type Intake = {
    confirmedBusinessId: string;
    id: string;
    reference: string;
    businessName: string;
    category: string;
    city: string;
    country: string;
    website: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    submittedAt: string;
    status: string;
    plan: {
        cart: WelcomeOffer[];
        note: string;
        archiveRequested: boolean;
        roadmap: {
            requiredBackendModules: string[];
        };
    };
};
type State = {
    kitReview: AlmaReviewReference;
    offers: WelcomeOffer[];
    catalogHash: string;
    pricingState: string;
    requests: Intake[];
    archiveStorageConfigured: boolean;
    error?: string;
};
export function WelcomeAdmin({ mode }: {
    mode: 'offers' | 'requests';
}) {
    const [data, setData] = useState<State | null>(null), [offers, setOffers] = useState<WelcomeOffer[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [url, setUrl] = useState(''), [confirmed, setConfirmed] = useState(false), [notice, setNotice] = useState(''), [runtime, setRuntime] = useState<'node' | 'php'>('node');
    const load = useCallback(async (signal?: AbortSignal) => { const response = await fetch('/api/welcome-admin', { cache: 'no-store', signal }), body = await response.json() as State; if (!response.ok)
        throw Error(body.error || 'Welcome administration unavailable.'); setData(body); setOffers(body.offers); }, []);
    useEffect(() => { const controller = new AbortController(), timer = setTimeout(() => { void load(controller.signal).catch(e => { if (!controller.signal.aborted)
        setError(e.message); }); }, 0); return () => { clearTimeout(timer); controller.abort(); }; }, [load]);
    async function publish() { if (!data)
        return; setBusy(true); setError(''); try {
        const response = await fetch('/api/welcome-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'publish-offers', catalogHash: data.catalogHash, confirmPricing: confirmed, offers: offers.map(({ key, amount, enabled,currency,qualification }) => ({ key, amount, enabled,currency,qualification })) }), signal: AbortSignal.timeout(60000) }), body = await response.json() as {
            error?: string;
            url: string;
            state: State;
            notice: string;
            id: string;
        };
        if (!response.ok)
            throw Error(body.error || 'Offer activation failed.');
        setUrl(body.url);
        setData(body.state);
        setOffers(body.state.offers);
        setNotice(body.notice);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Offer activation failed.');
    }
    finally {
        setBusy(false);
    } }
    async function research(id: string) { setBusy(true); setError(''); try {
        const response = await fetch('/api/welcome-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'research-intake', requestId: id }), signal: AbortSignal.timeout(30000) }), body = await response.json() as {
            error?: string;
            url: string;
            state: State;
            notice: string;
            id: string;
        };
        if (!response.ok)
            throw Error(body.error || 'Research request failed.');
        window.location.assign('/admin?' + new URLSearchParams({ view: 'scan', requestId: body.id }));
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Research request failed.');
        setBusy(false);
    } }
    async function adopt(id: string) { setBusy(true); setError(''); try {
        const response = await fetch('/api/welcome-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ operation: 'adopt-intake', requestId: id, runtime }) }), body = await response.json() as {
            error?: string;
            status: string;
            boundary: string;
            businessId: string;
        };
        if (!response.ok)
            throw Error(body.error || 'Scope import needs review.');
        setNotice(body.boundary);
        if (body.status === 'scope-saved-and-linked')
            window.location.assign('/admin?' + new URLSearchParams({ view: 'analysis', businessId: body.businessId }));
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Scope import needs review.');
    }
    finally {
        setBusy(false);
    } }
    return <section className="we-admin-offers"><header className="gw-page-heading"><div><p className="cui-eyebrow">CUSTOMER JOURNEY / INTERNAL CONTROLS</p><h1>{mode === 'offers' ? 'Welcome offers & starting prices' : 'Registered projects'}</h1><p>{mode === 'offers' ? 'Review the proposal prices, capacity and terms before activating a customer intake link.' : 'Declared details, selected services, private review uploads and the next controlled research step.'}</p></div><button className="cui-secondary" disabled={busy} onClick={() => void load().catch(e => setError(e.message))}>Refresh</button></header>{error && <p className="we-admin-notice" role="alert">{error}</p>}{notice && <p className="we-admin-notice" role="status">{notice}</p>}{!data && <p>Loading your private workspace…</p>}
 {data && mode === 'offers' && <><div className="we-admin-notice"><strong>{data.pricingState === 'proposal' ? 'These are suggested starting prices.' : 'Saved prices come from your agency service catalog.'}</strong><p>Prices use the displayed quote currency and remain estimates until final scope approval. Review staffing for the 1–2 hour callback target and the 30-day correction window. Nothing here enables an unimplemented automation.</p><p>{welcomeServiceTerms.corrections}</p><p>ZIP/RAR uploads require private object storage: {data.archiveStorageConfigured ? 'binding present; verify storage and retention operationally' : 'not configured'}. Archives are review files and are never executed.</p></div><AlmaKitReadiness review={data.kitReview}/>{[{ id: 'plans', title: 'Recommended starting plans' }, ...welcomeStages].map(stage => <details key={stage.id} open={stage.id === 'plans'}><summary>{stage.title} · {offers.filter(o => stage.id === 'plans' ? o.bundle : !o.bundle && o.stage === stage.id).length} offers</summary><table><thead><tr><th>Offer</th><th>Starting price</th><th>Offer for review</th></tr></thead><tbody>{offers.filter(o => stage.id === 'plans' ? o.bundle : !o.bundle && o.stage === stage.id).map(o => <tr key={o.key}><td><strong>{o.name}</strong><br /><small>{o.leadTime} · {o.availability === 'review-first' ? 'Reviewed existing foundation' : 'Personal integration / consultation'}</small>{requiresPresetQualification(o.key)&&<PresetQualificationEditor offer={o} disabled={busy} onChange={qualification=>setOffers(old=>old.map(x=>x.key===o.key?{...x,qualification}:x))}/>}</td><td><select aria-label={o.name + ' currency'} value={o.currency} disabled={busy} onChange={e=>setOffers(old=>old.map(x=>x.key===o.key?{...x,currency:e.target.value}:x))}><option value="USD">USD</option><option value="EUR">EUR</option></select><input type="number" min={0} max={1000000} step="0.01" aria-label={o.name + ' starting price'} value={o.amount ?? ''} placeholder="Quote" disabled={busy} onChange={e => setOffers(old => old.map(x => x.key === o.key ? { ...x, amount: e.target.value === '' ? null : Number(e.target.value) } : x))}/><small>{o.cadence === 'monthly' ? ' / month' : ' one-time'}</small></td><td><input type="checkbox" aria-label={'Offer ' + o.name + ' for review'} checked={o.enabled} disabled={busy} onChange={e => setOffers(old => old.map(x => x.key === o.key ? { ...x, enabled: e.target.checked } : x))}/></td></tr>)}</tbody></table></details>)}<label className="we-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={busy}/><span>I reviewed starting prices, available delivery capacity, callback staffing and correction-window scope. Custom services remain subject to individual review and provider costs.</span></label><div className="we-admin-profile-actions"><button className="we-button dark" onClick={() => void publish()} disabled={!confirmed || busy}>{busy ? 'Saving reviewed offers…' : 'Activate reviewed offers & create link'}<Icon name="arrow" size={16}/></button><a href="/welcome" target="_blank" rel="noopener noreferrer" className="we-button light">Open pricing guide ↗</a></div>{url && <div className="we-admin-notice"><strong>Your customer welcome link</strong><a className="we-quote-url" href={url} target="_blank" rel="noopener noreferrer">{url}</a><p>Use this exact link for your customer journey. To make /welcome use it by default, configure the deployment’s GROWTH_OS_WELCOME_PORTAL_TOKEN using the offer value from this URL. Keep the Site audience private until public-launch checks pass.</p><button className="cui-secondary" onClick={() => void navigator.clipboard.writeText(url).then(() => setNotice('Welcome link copied.')).catch(() => setNotice('Select and copy the welcome link above.'))}>Copy welcome link</button></div>}</>}
 {data && mode === 'requests' && <>{!data.requests.length ? <div className="cui-empty"><strong>No welcome projects registered yet.</strong><p>Activate your reviewed offer profile, then use its customer link.</p><a className="cui-primary" href="/admin?view=offers">Review welcome offers →</a></div> : <div className="we-intake-grid">{data.requests.map(r => <article className="we-intake-card" key={r.id}><small>{r.reference} · {new Date(r.submittedAt).toLocaleString()}</small><h3>{r.businessName}</h3><p>{r.category} · {r.city}, {r.country}</p><p><strong>{r.contactName}</strong><br />{r.contactEmail}{r.contactPhone && <><br />{r.contactPhone}</>}</p><ul>{r.plan.cart.map(o => <li key={o.key}>{o.name} · {welcomePrice(o)}</li>)}</ul>{r.plan.note && <p>{r.plan.note}</p>}<details><summary>Proposed backend requirements</summary><p>{r.plan.roadmap.requiredBackendModules.join(', ') || 'Individual integration scope'}</p><p>Declared selections are not installed or approved modules. Research and scope acceptance remain explicit.</p></details><div className="we-actions">{r.confirmedBusinessId && <><select aria-label="Reviewed client runtime" value={runtime} onChange={e => setRuntime(e.target.value as 'node' | 'php')}><option value="node">Node.js</option><option value="php">PHP</option></select><button className="we-button dark" disabled={busy} onClick={() => void adopt(r.id)}>Apply confirmed scope to dossier</button></>}<button className="we-button light" disabled={busy} onClick={() => void research(r.id)}>Review in research desk<Icon name="arrow" size={15}/></button>{r.plan.archiveRequested && <a className="we-button light" href={'/api/welcome-upload?' + new URLSearchParams({ requestId: r.id })} target="_blank" rel="noopener noreferrer" download>Source archive, if received ↗</a>}</div><p>Callback target: 1–2 working hours during staffed hours. Track the actual staff follow-up separately.</p></article>)}</div>}</>}
 </section>;
}
