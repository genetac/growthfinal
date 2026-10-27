import {normalizePresetQualification,presetOfferPolicy,requiresPresetQualification} from './preset-qualification';
import {moduleContract} from './module-contract';
import {issueProjectStatusToken} from './project-operations';
import {almaReviewReference} from './alma-review-reference';
import {normalizeModuleChoices} from './module-presentation';
import { env } from 'cloudflare:workers';
import { and, desc, eq, like } from 'drizzle-orm';
import { getDb } from '@/db';
import { agencyServiceCatalogItems, agencyOrderPortals, agencyOrderRequests, activityEvents } from '@/db/schema';
import { assertRequestPermission } from './access';
import { actorFromRequest, runtimeValue } from './runtime';
import { ensureWorkspaceIdentity } from './product-data';
import { normalizeAgencyServiceCatalogInput } from './agency-sales-contract';
import { saveAgencyOrderPortal, issueAgencyOrderPortal, getPublicAgencyOrderPortal, submitPublicAgencyOrder, linkAgencyOrderToBusiness } from './agency-order-engine';
import { sha256Hex } from './public-api-contract';
import { stableAgencyOrderJson } from './agency-order-contract';
import { encryptCredential, decryptCredential } from './credential-vault';
import { createResearchRequest, researchSnapshot } from './research-requests';
import { loadClientPresentationSelection, saveClientPresentationSelection } from './client-presentation-storage';
import { welcomeProposalOffers, welcomeServiceCode, welcomeCatalogVersion, welcomeEstimate, welcomeRoadmap, validateWelcomeCart, welcomeServiceTerms, type WelcomeOffer, type WelcomeBusiness,welcomePaymentSchedule,previousWelcomeTerms } from './welcome-catalog';
export const maxWelcomeUploadBytes = 8388608;
type CatalogRow = typeof agencyServiceCatalogItems.$inferSelect;
const parse = (raw: string) => { try {
    return JSON.parse(raw);
}
catch {
    return null;
} };
async function admin(request: Request) { const access = await assertRequestPermission(request, 'approve'); if (access.businessIds !== null)
    throw Error('Welcome offers and customer intake require workspace-wide administrator access.'); return ensureWorkspaceIdentity(access.ownerEmail); }
function projectOffers(rows:CatalogRow[],allowed?:Set<string>,includeQualification=false){return welcomeProposalOffers.map(def=>{const row=rows.find(r=>r.code===welcomeServiceCode(def.key)),eligibility=row?parse(row.eligibilityJson):null,policy=row?presetOfferPolicy(def.key,row.priceType,row.amount,eligibility?.presetQualification):null;return {...def,...(row?{serviceId:row.id,name:row.name,description:row.description,amount:row.amount,currency:row.currency,cadence:row.billingCadence==='monthly'?'monthly' as const:'one-time' as const,priceType:row.priceType as WelcomeOffer['priceType']}:{}),...(includeQualification&&policy?.qualification?{qualification:policy.qualification}:{}),...(policy?.blockedLegacy&&!includeQualification?{amount:null,priceType:'custom' as const}:{}),enabled:Boolean(row&&row.status==='active'&&eligibility?.orderable&&!policy?.blockedLegacy&&(!allowed||allowed.has(row.id)))};});}
const applyCatalogChanges = (items: unknown[]) => getDb().batch(items as unknown as Parameters<ReturnType<typeof getDb>['batch']>[0]);
const catalogHash = (offers: WelcomeOffer[]) => sha256Hex(stableAgencyOrderJson({ version: welcomeCatalogVersion, offers, terms: welcomeServiceTerms }));
async function rowsFor(workspaceId: string) { return getDb().select().from(agencyServiceCatalogItems).where(and(eq(agencyServiceCatalogItems.workspaceId, workspaceId), like(agencyServiceCatalogItems.code, 'service.welcome-%'))); }
export async function welcomeAdminState(request: Request) { const workspace = await admin(request), rows = await rowsFor(workspace.id), offers = projectOffers(rows,undefined,true), portals = await getDb().select({ id: agencyOrderPortals.id, name: agencyOrderPortals.name, status: agencyOrderPortals.status, validUntil: agencyOrderPortals.validUntil }).from(agencyOrderPortals).where(and(eq(agencyOrderPortals.workspaceId, workspace.id), eq(agencyOrderPortals.name, 'Growth OS welcome'))).orderBy(desc(agencyOrderPortals.updatedAt)).limit(5); const intake = await getDb().select().from(agencyOrderRequests).where(and(eq(agencyOrderRequests.workspaceId, workspace.id), eq(agencyOrderRequests.source, 'welcome-intake'))).orderBy(desc(agencyOrderRequests.submittedAt)).limit(100); const linkedResearch = await env.DB.prepare("SELECT r.id,r.identity_state,r.selected_business_id FROM research_requests r JOIN agency_order_requests q ON r.id='welcome_'||q.id AND q.workspace_id=r.workspace_id WHERE q.workspace_id=? AND q.source='welcome-intake' ORDER BY q.submitted_at DESC LIMIT 100").bind(workspace.id).all<{
    id: string;
    identity_state: string;
    selected_business_id: string;
}>(); return { offers: rows.length ? offers : welcomeProposalOffers, catalogHash: await catalogHash(projectOffers(rows)), pricingState: rows.length ? 'saved' : 'proposal', portals, requests: intake.filter(r => parse(r.intakeSnapshotJson)?.welcomePlan).map(r => { const data = parse(r.intakeSnapshotJson); return { id: r.id, reference: r.publicReference, businessName: r.businessName, category: r.category, city: r.city, country: r.country, website: r.website, contactName: r.contactName, contactEmail: r.contactEmail, contactPhone: r.contactPhone, submittedAt: r.submittedAt, status: r.status, confirmedBusinessId: linkedResearch.results.find(item => item.id === 'welcome_' + r.id && item.identity_state === 'confirmed')?.selected_business_id || '', plan: data.welcomePlan }; }), terms: welcomeServiceTerms, archiveStorageConfigured: Boolean(env.BUCKET), kitReview: almaReviewReference }; }
export async function publishWelcomeOffers(request: Request, input: Record<string, unknown>) {
    const workspace = await admin(request);
    if (input.confirmPricing !== true)
        throw Error('Review starting prices, delivery capacity and scope before activating intake.');
    if (!Array.isArray(input.offers) || input.offers.length !== welcomeProposalOffers.length)
        throw Error('Review the complete offer list.');
    const existing = await rowsFor(workspace.id);
    if (input.catalogHash !== await catalogHash(projectOffers(existing)))
        throw Error('Prices changed in another session. Reload before saving.');
    const seen = new Set<string>(), timestamp = new Date().toISOString();
    const normalized = input.offers.map(value => { if (!value || typeof value !== 'object')
        throw Error('Invalid service offer.'); const row = value as Record<string, unknown>, def = welcomeProposalOffers.find(o => o.key === row.key); if (!def || seen.has(def.key))
        throw Error('Use unique known offer keys.'); seen.add(def.key); if (typeof row.enabled !== 'boolean' || row.amount !== null && (typeof row.amount !== 'number' || !Number.isFinite(row.amount) || row.amount < 0 || row.amount > 1000000))
        throw Error('Enter a valid starting price.'); const qualification=requiresPresetQualification(def.key)?normalizePresetQualification(row.qualification):null,quoteRequired=requiresPresetQualification(def.key)&&!qualification;const spec = normalizeAgencyServiceCatalogInput({ code: 'welcome-' + def.key, name: def.name, description: def.description, status: row.enabled ? 'active' : 'inactive', currency:['USD','EUR'].includes(String(row.currency||def.currency))?String(row.currency||def.currency):(()=>{throw Error('Choose USD or EUR.');})(), priceType:row.amount===null||quoteRequired?'custom':def.priceType, amount:quoteRequired?null:row.amount, billingCadence: def.cadence, deliverables: [...def.solutionIds.map(id => 'Solution: ' + id), def.leadTime,...(def.key==='plan-partner'?[welcomeServiceTerms.scope,welcomeServiceTerms.payments,welcomeServiceTerms.delivery,welcomeServiceTerms.technicalWarranty,welcomeServiceTerms.feedback]:[]), welcomeServiceTerms.corrections], eligibility: { orderable: row.enabled, goals: [], websiteState: 'any' } }); const old = existing.find(r => r.code === spec.code); return { id: old?.id || 'welcome_service_' + crypto.randomUUID(), ...spec,eligibility:{...spec.eligibility,...(qualification?{presetQualification:qualification}:{})} };  });
    if (!normalized.some(r => r.status === 'active'))
        throw Error('Enable at least one service for intake.');
    await applyCatalogChanges(normalized.map(row => getDb().insert(agencyServiceCatalogItems).values({ id: row.id, workspaceId: workspace.id, code: row.code, name: row.name, description: row.description, status: row.status, currency: row.currency, priceType: row.priceType, amount: row.amount, billingCadence: row.billingCadence, deliverablesJson: JSON.stringify(row.deliverables), eligibilityJson: JSON.stringify(row.eligibility), createdBy: actorFromRequest(request), updatedAt: timestamp }).onConflictDoUpdate({ target: [agencyServiceCatalogItems.workspaceId, agencyServiceCatalogItems.code], set: { status: row.status, amount: row.amount, priceType: row.priceType, currency: row.currency, description: row.description, deliverablesJson: JSON.stringify(row.deliverables), eligibilityJson: JSON.stringify(row.eligibility), updatedAt: timestamp } })));
    const previous = await getDb().query.agencyOrderPortals.findFirst({ where: and(eq(agencyOrderPortals.workspaceId, workspace.id), eq(agencyOrderPortals.name, 'Growth OS welcome'), eq(agencyOrderPortals.status, 'active')), orderBy: [desc(agencyOrderPortals.updatedAt)] });
    const portal = await saveAgencyOrderPortal(request, { portalId: previous?.id, name: 'Growth OS welcome', headline: 'A practical plan for your business', introduction: 'Choose services, register your project and review the proposed scope with a professional. ' + welcomeServiceTerms.callback, catalogItemIds: normalized.filter(r => r.status === 'active').map(r => r.id), validDays: 365 });
    const issued = await issueAgencyOrderPortal(request, portal.id);
    return { url: new URL('/welcome?' + new URLSearchParams({ offer: issued.token }), request.url).href, expiresAt: issued.expiresAt, state: await welcomeAdminState(request), notice: 'Starting prices are saved in the agency catalog. This is a review request, not payment or automatic fulfilment. Reissuing the link replaces the previous capability.' };
}
export async function publicWelcomeCatalog(tokenValue?: string) { const token = tokenValue || runtimeValue('GROWTH_OS_WELCOME_PORTAL_TOKEN'); if (!token)
    return { live: false as const, offers: welcomeProposalOffers, catalogHash: 'proposal', terms: welcomeServiceTerms }; if (!/^[A-Za-z0-9_-]{40,160}$/.test(token))
    throw Error('This welcome link is unavailable.'); const shared = await getPublicAgencyOrderPortal(token); if (!shared)
    throw Error('This welcome link is unavailable or expired.'); const portal = await getDb().query.agencyOrderPortals.findFirst({ where: eq(agencyOrderPortals.id, shared.portal.id) }); if (!portal)
    throw Error('Welcome profile unavailable.'); const offers = projectOffers(await rowsFor(portal.workspaceId), new Set(shared.services.map(s => s.id))); if (!offers.some(o => o.enabled))
    throw Error('No welcome offers are active.'); return { live: true as const, offers, catalogHash: await catalogHash(offers), terms: welcomeServiceTerms, token, portalId: portal.id, workspaceId: portal.workspaceId }; }
function clean(value: unknown, max: number) { return typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''; }
async function welcomeReceipt(row: typeof agencyOrderRequests.$inferSelect, result: Record<string, unknown>) {
    const plan = parse(row.intakeSnapshotJson)?.welcomePlan;
    let uploadTicket = '';
    const expiresAt = Date.parse(row.submittedAt) + 86400000;
    if (plan?.archiveRequested && expiresAt > Date.now() && env.BUCKET && runtimeValue('GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY'))
        uploadTicket = await encryptCredential(JSON.stringify({ kind: 'welcome-upload-v1', workspaceId: row.workspaceId, portalId: row.portalId, requestId: row.id, expiresAt }));
    return { ...result, projectStatusToken:await issueProjectStatusToken(row.workspaceId,row.id), roadmap: plan.roadmap, estimate: plan.estimate, uploadTicket, uploadAvailable: Boolean(uploadTicket), terms:plan.terms||previousWelcomeTerms,paymentSchedule:plan.paymentSchedule||[], notification:'agency-inbox', externalNotificationSent: false };
}
export async function registerWelcomeProject(input: Record<string, unknown>) {
    if (input.archiveRequested === true && input.archiveConsent !== true)
        throw Error('Confirm that you may share the sanitized source archive for professional review.');
    const catalog = await publicWelcomeCatalog(clean(input.token, 200));
    if (!catalog.live)
        throw Error('The operator must activate the welcome profile before receiving requests.');
    const moduleChoices=normalizeModuleChoices(input.moduleChoices);
    const fingerprintFields={ catalogHash: input.catalogHash, cart: input.cart, businessName: clean(input.businessName, 200), website: clean(input.website, 500), category: clean(input.category, 160), city: clean(input.city, 120), country: clean(input.country, 80), contactName: clean(input.contactName, 160), contactEmail: clean(input.contactEmail, 254).toLowerCase(), contactPhone: clean(input.contactPhone, 80), note: clean(input.note, 1800), company: clean(input.company, 100), consent: input.consent === true, archiveRequested: input.archiveRequested === true, archiveConsent: input.archiveConsent === true };
    const fingerprint=await sha256Hex(stableAgencyOrderJson({...fingerprintFields,moduleChoices}));
    const existing = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.workspaceId, catalog.workspaceId), eq(agencyOrderRequests.portalId, catalog.portalId), eq(agencyOrderRequests.idempotencyKey, clean(input.idempotencyKey, 200))) });
    if (existing) {
        const savedPlan=parse(existing.intakeSnapshotJson)?.welcomePlan;const expected=savedPlan?.schemaVersion===1&&input.moduleChoices===undefined?await sha256Hex(stableAgencyOrderJson(fingerprintFields)):fingerprint;
        if(savedPlan?.fingerprint!==expected)
            throw Error('This submission key belongs to a different saved request. Review the original before starting another.');
        return welcomeReceipt(existing, { duplicate: true, reference: existing.publicReference, status: 'received' });
    }
    if (input.catalogHash !== catalog.catalogHash)
        throw Error('Prices or scope changed. Reload and review the current estimate.');
    const cart = validateWelcomeCart(input.cart, catalog.offers), business: WelcomeBusiness = { name: clean(input.businessName, 200), website: clean(input.website, 500), category: clean(input.category, 160), city: clean(input.city, 120), country: clean(input.country, 80) }, roadmap = welcomeRoadmap(business, cart), estimate = welcomeEstimate(cart);
    const welcomePlan = { schemaVersion:2,moduleContracts:[...new Set(cart.flatMap(o=>[...o.solutionIds,...o.includedFoundationIds||[]]))].map(id=>moduleContract(id)),moduleChoices,terms:{...welcomeServiceTerms},paymentSchedule:welcomePaymentSchedule(cart), catalogVersion: welcomeCatalogVersion, catalogHash: catalog.catalogHash, fingerprint, cart: cart.map(({ key, serviceId, name, amount, currency, cadence, availability, leadTime, solutionIds, includedFoundationIds }) => ({ key, serviceId, name, amount, currency, cadence, availability, leadTime, solutionIds, ...(includedFoundationIds?{includedFoundationIds}:{}) })), estimate, roadmap, termsVersion: welcomeServiceTerms.version, note: clean(input.note, 1800), archiveRequested: input.archiveRequested === true };
    const result = await submitPublicAgencyOrder(catalog.token, { ...input, businessName: business.name, website: business.website, category: business.category, city: business.city, country: business.country, selectedServiceIds: cart.map(r => r.serviceId), goal: business.website ? 'fix-existing-website' : 'launch-new-website', goalDetail: clean(input.note, 1800), budgetCurrency: cart[0].currency, autonomyPreference: 'approve-before-changes', desiredStart: 'this-month' }, undefined, welcomePlan);
    const row = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.workspaceId, catalog.workspaceId), eq(agencyOrderRequests.portalId, catalog.portalId), eq(agencyOrderRequests.publicReference, result.reference)) });
    if (!row)
        throw Error('The saved request needs review. Retry the same submission.');
    return welcomeReceipt(row, result);
}
type UploadScope = {
    kind: string;
    workspaceId: string;
    portalId: string;
    requestId: string;
    expiresAt: number;
};
async function uploadScope(ticket: string) { if (!ticket || ticket.length > 2400)
    throw Error('A current upload ticket is required.'); const scope = parse(await decryptCredential(ticket)) as UploadScope; if (!scope || scope.kind !== 'welcome-upload-v1' || !Number.isFinite(scope.expiresAt) || scope.expiresAt <= Date.now())
    throw Error('The upload window expired. Contact your professional.'); const row = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.id, scope.requestId), eq(agencyOrderRequests.workspaceId, scope.workspaceId), eq(agencyOrderRequests.portalId, scope.portalId)) }); const portal = await getDb().query.agencyOrderPortals.findFirst({ where: eq(agencyOrderPortals.id, scope.portalId) }); if (!row || !portal || portal.status !== 'active' || Date.parse(portal.validUntil) <= Date.now() || parse(row.intakeSnapshotJson)?.welcomePlan?.archiveRequested !== true)
    throw Error('This upload request is unavailable.'); return { scope, row }; }
export async function authorizeWelcomeUpload(ticket: string) { await uploadScope(ticket); }
const archiveKey = (requestId: string) => 'welcome-uploads/' + requestId + '.archive';
export async function saveWelcomeArchive(ticket: string, name: string, bytes: Uint8Array) {
    const { scope, row } = await uploadScope(ticket);
    if (!env.BUCKET)
        throw Error('Private archive storage is not configured.');
    if (!bytes.length || bytes.length > maxWelcomeUploadBytes)
        throw Error('Choose a ZIP or RAR file up to 8 MiB.');
    const filename = name.replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 120), zip = bytes[0] === 0x50 && bytes[1] === 0x4b && ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6)), rar = [82, 97, 114, 33, 26, 7].every((v, i) => bytes[i] === v);
    if (!(/\.zip$/i.test(filename) && zip || /\.rar$/i.test(filename) && rar))
        throw Error('The archive filename and signature must identify ZIP or RAR.');
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer))).map(n => n.toString(16).padStart(2, '0')).join(''), key = archiveKey(scope.requestId);
    async function receipt() { try {
        await getDb().insert(activityEvents).values({ id: 'welcome-upload:' + scope.requestId, workspaceId: scope.workspaceId, businessId: null, actor: 'welcome-visitor', action: 'website-review-uploaded', detail: JSON.stringify({ requestId: scope.requestId, reference: row.publicReference, filename, sha256: digest, bytes: bytes.length, state: 'quarantined-review', executed: false }) }).onConflictDoNothing();
        return true;
    }
    catch {
        return false;
    } }
    const old = await env.BUCKET.head(key);
    if (old) {
        if (old.customMetadata?.sha256 === digest)
            return { saved: true, duplicate: true, filename: old.customMetadata.filename, state: 'private-review', executed: false, receiptSaved: await receipt() };
        throw Error('This request already has a source archive. Contact the team to replace it.');
    }
    const saved = await env.BUCKET.put(key, bytes, { onlyIf: { etagDoesNotMatch: '*' }, httpMetadata: { contentType: 'application/octet-stream' }, customMetadata: { workspaceId: scope.workspaceId, requestId: scope.requestId, portalId: scope.portalId, filename, sha256: digest, state: rar ? 'manual-rar-review' : 'quarantined-zip-review', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 30 * 86400000).toISOString() } });
    if (!saved)
        throw Error('An archive was received concurrently. Retry the same file.');
    return { saved: true, duplicate: false, filename, state: rar ? 'manual-rar-review' : 'quarantined-zip-review', executed: false, receiptSaved: await receipt() };
}
export async function welcomeArchiveForAdmin(request: Request, requestId: string) { const workspace = await admin(request), row = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.id, requestId), eq(agencyOrderRequests.workspaceId, workspace.id)) }); if (!row || !parse(row.intakeSnapshotJson)?.welcomePlan || !env.BUCKET)
    return null; const object = await env.BUCKET.get(archiveKey(requestId)); if (!object || object.customMetadata?.workspaceId !== workspace.id)
    return null; const expiry = Date.parse(object.customMetadata.expiresAt || ''); if (!Number.isFinite(expiry) || expiry <= Date.now())
    return null; return object; }
export async function researchWelcomeIntake(request: Request, requestId: string) { const workspace = await admin(request), row = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.workspaceId, workspace.id), eq(agencyOrderRequests.id, requestId)) }); if (!row || !parse(row.intakeSnapshotJson)?.welcomePlan)
    throw Error('Choose an intake available in this workspace.'); const access = await assertRequestPermission(request, 'approve'); return createResearchRequest(access.ownerEmail, actorFromRequest(request), { id: 'welcome_' + row.id, mode: row.website ? 'website' : 'business', business: row.businessName, website: row.website, category: row.category, city: row.city, country: row.country }); }
export async function adoptWelcomeIntake(request: Request, requestId: string, runtime: 'node' | 'php') {
    if (!['node', 'php'].includes(runtime))
        throw Error('Choose the reviewed client runtime.');
    const workspace = await admin(request), access = await assertRequestPermission(request, 'approve');
    const row = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.workspaceId, workspace.id), eq(agencyOrderRequests.id, requestId)) });
    const plan = row && parse(row.intakeSnapshotJson)?.welcomePlan;
    if (!row || !plan)
        throw Error('Choose an intake available in this workspace.');
    const currentOffers = await rowsFor(workspace.id);
    if (plan.cart.some((item: {
        serviceId: string;
        amount: number | null;
        currency: string;
        cadence: string;
    }) => !currentOffers.some(offer => offer.id === item.serviceId && offer.status === 'active' && offer.amount === item.amount && offer.currency === item.currency && offer.billingCadence === item.cadence)))
        throw Error('Starting prices changed since this request. Reconcile the quote before importing its scope.');
    const research = (await researchSnapshot(access.ownerEmail, 'welcome_' + row.id))[0];
    if (research.identity_state !== 'confirmed' || !research.selected_business_id)
        throw Error('Confirm the exact business in this intake’s research request first.');
    const businessId = research.selected_business_id;
    if (row.linkedBusinessId && row.linkedBusinessId !== businessId)
        throw Error('This intake is linked to another identity. Review the correction before applying scope.');
    const previous = await loadClientPresentationSelection(workspace.id, businessId);
    if (previous && previous.selection.runtime !== runtime)
        throw Error('The dossier uses another runtime. Review its saved choices before importing this scope.');
    const selection = { ...previous?.selection,...(plan.moduleChoices?{implementationChoices:normalizeModuleChoices(plan.moduleChoices)}:{}), runtime, modules: [...new Set([...(previous?.selection.modules || []), ...plan.roadmap.requiredBackendModules])], solutionIds: [...new Set([...(previous?.selection.solutionIds || []), ...plan.cart.flatMap((o: {
                    solutionIds: string[];
                }) => o.solutionIds)])], serviceIds: [...new Set([...(previous?.selection.serviceIds || []), ...plan.cart.map((o: {
                    serviceId: string;
                }) => o.serviceId)])] };
    const equal = previous && stableAgencyOrderJson(previous.selection) === stableAgencyOrderJson(selection);
    const saved = equal ? previous : await saveClientPresentationSelection(workspace.id, businessId, selection, previous?.revision || 0, actorFromRequest(request));
    try {
        await linkAgencyOrderToBusiness(request, { orderRequestId: row.id, businessId });
        return { businessId, revision: saved.revision, status: 'scope-saved-and-linked', boundary: 'Selected service, module and price IDs are saved as a proposal. No integration was installed and no launch was authorized.' };
    }
    catch {
        return { businessId, revision: saved.revision, status: 'scope-saved-link-needs-review', boundary: 'Dossier choices are saved. Order linking needs review; retry this action without running another scan.' };
    }
}
/** Bounded maintenance; the intended host must actually invoke its scheduler. */
export async function purgeExpiredWelcomeArchives() {
    const bucket = env.BUCKET;
    if (!bucket)
        return { scanned: 0, deleted: 0, configured: false };
    const marker = 'welcome-retention/cursor.json', saved = await bucket.get(marker);
    let cursor: string | undefined;
    if (saved) {
        try {
            const state = await saved.json<{
                cursor?: string;
            }>();
            if (typeof state.cursor === 'string' && state.cursor.length < 4096)
                cursor = state.cursor;
        }
        catch { }
    }
    const page = await bucket.list({ prefix: 'welcome-uploads/', cursor, limit: 100 });
    let deleted = 0;
    for (const item of page.objects) {
        const object = await bucket.head(item.key), expiry = Date.parse(object?.customMetadata?.expiresAt || '');
        if (Number.isFinite(expiry) && expiry <= Date.now()) {
            await bucket.delete(item.key);
            deleted++;
        }
    }
    await bucket.put(marker, JSON.stringify({ cursor: page.truncated ? page.cursor : undefined, updatedAt: new Date().toISOString() }), { httpMetadata: { contentType: 'application/json' } });
    return { scanned: page.objects.length, deleted, configured: true, continuation: page.truncated };
}
