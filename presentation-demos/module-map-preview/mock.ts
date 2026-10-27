/** In-memory stand-in for /api/module-pricing, built from the real pure pricing,
 * detection and catalogue logic. Preview only: nothing is saved or sent. */
import { solutions, solutionGroups } from '@/lib/solution-catalog';
import { almaCapability } from '@/lib/alma-kit-capabilities';
import { businessTypes, detectBusinessType, isBusinessType, moduleBasePrice, typePrice, validateTypePriceInput, type BusinessType } from '@/lib/module-business-pricing';

const overrides = new Map<string, number | null>([['loyalty|fitness', 690]]);
const sample = [
  { id: 'r1', reference: 'REQ-2026-68C4346A', businessName: 'Ritmo sporto klubas', category: 'Sporto klubas ir jogos studija', city: 'Alytus', website: '' },
  { id: 'r2', reference: 'REQ-2026-79855AFE', businessName: 'Studija Grožis', category: 'Grožio salonas, manikiūras', city: 'Alytus', website: '' },
  { id: 'r3', reference: 'REQ-2026-94866403', businessName: 'UAB Statybų meistrai', category: 'Stogų ir apdailos darbai', city: 'Kaunas', website: '' },
  { id: 'r4', reference: 'REQ-2026-0A1C2B3D', businessName: 'Alma Chaab', category: 'Libano virtuvės restoranas', city: 'Kėdainiai', website: 'https://almachaab.lt' },
];
const confirmed = new Map<string, { type: BusinessType; by: string; at: string }>([['r4', { type: 'restaurant', by: 'owner@example.invalid', at: new Date(Date.now() - 3 * 86400000).toISOString() }]]);

function state() {
  const modules = solutions.map(s => {
    const base = moduleBasePrice(s.id, null), cap = almaCapability(s.id);
    const prices = Object.fromEntries(businessTypes.map(t => { const k = `${s.id}|${t.id}`; return [t.id, typePrice(s.id, t.id, base, overrides.has(k) ? { amount: overrides.get(k)! } : null)]; }));
    return { id: s.id, title: s.title, group: s.group, groupTitle: solutionGroups.find(g => g[0] === s.group)?.[1] || s.group, outcome: s.outcome, bestFor: s.bestFor, delivery: s.delivery, base, currency: 'EUR', priceSource: 'proposal', prices, coverage: { presence: cap.presence, note: cap.note } };
  });
  const requests = sample.map(r => { const detected = detectBusinessType({ category: r.category, name: r.businessName, website: r.website }), c = confirmed.get(r.id); return { ...r, detected, businessType: c?.type || detected.type, confirmed: c ? { by: c.by, at: c.at } : null }; });
  return { businessTypes, modules, requests, pricingState: 'proposal' };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
export async function mockFetch(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
  await new Promise(r => setTimeout(r, 150));
  if (url.pathname !== '/api/module-pricing') return json({ error: 'Not available in this preview.' }, 404);
  if ((init?.method || 'GET') === 'GET') return json(state());
  try {
    const body = JSON.parse(String(init?.body || '{}'));
    if (body.operation === 'set-price') { const v = validateTypePriceInput(body), k = `${v.moduleId}|${v.businessType}`; if (v.amount === 'reset') overrides.delete(k); else overrides.set(k, v.amount); return json(state()); }
    if (body.operation === 'confirm-type') { if (!isBusinessType(body.businessType) || !sample.some(r => r.id === body.requestId)) throw Error('Choose a registered request and a business type.'); confirmed.set(body.requestId, { type: body.businessType, by: 'you (preview)', at: new Date().toISOString() }); return json(state()); }
    throw Error('Choose a supported module pricing action.');
  } catch (e) { return json({ error: e instanceof Error ? e.message : 'Error' }, 400); }
}
