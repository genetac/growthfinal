/** Persistence for per-business-type module prices and confirmed request
 * business types. Workspace-wide owner/admin only, like welcome offers. */
import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { moduleBusinessPrices, intakeBusinessTypes, agencyOrderRequests } from '@/db/schema';
import { assertRequestPermission } from './access';
import { actorFromRequest } from './runtime';
import { ensureWorkspaceIdentity } from './product-data';
import { welcomeAdminState } from './welcome-intake';
import { solutions, solutionGroups } from './solution-catalog';
import { almaCapability } from './alma-kit-capabilities';
import { businessTypes, detectBusinessType, isBusinessType, moduleBasePrice, typePrice, validateTypePriceInput, type BusinessType } from './module-business-pricing';

async function workspaceAdmin(request: Request) {
  const access = await assertRequestPermission(request, 'approve');
  if (access.businessIds !== null) throw Error('Module pricing requires workspace-wide administrator access.');
  return ensureWorkspaceIdentity(access.ownerEmail);
}

export async function modulePricingState(request: Request) {
  const workspace = await workspaceAdmin(request);
  const welcome = await welcomeAdminState(request);
  const single = new Map(welcome.offers.filter(o => !o.bundle && o.solutionIds.length === 1).map(o => [o.solutionIds[0], o]));
  const rows = await getDb().select().from(moduleBusinessPrices).where(eq(moduleBusinessPrices.workspaceId, workspace.id));
  const confirmed = await getDb().select().from(intakeBusinessTypes).where(eq(intakeBusinessTypes.workspaceId, workspace.id));
  const modules = solutions.map(s => {
    const offer = single.get(s.id), base = moduleBasePrice(s.id, offer?.amount ?? null), currency = offer?.currency || 'EUR';
    const prices = Object.fromEntries(businessTypes.map(t => {
      const row = rows.find(r => r.moduleId === s.id && r.businessType === t.id);
      return [t.id, typePrice(s.id, t.id, base, row ? { amount: row.amountCents === null ? null : row.amountCents / 100 } : null)];
    }));
    const cap = almaCapability(s.id);
    return { id: s.id, title: s.title, group: s.group, groupTitle: solutionGroups.find(g => g[0] === s.group)?.[1] || s.group, outcome: s.outcome, bestFor: s.bestFor, delivery: s.delivery, base, currency, priceSource: offer?.serviceId ? 'saved' : 'proposal', prices, coverage: { presence: cap.presence, note: cap.note } };
  });
  const requests = welcome.requests.map(r => {
    const detected = detectBusinessType({ category: r.category, name: r.businessName, website: r.website });
    const saved = confirmed.find(c => c.requestId === r.id);
    return { id: r.id, reference: r.reference, businessName: r.businessName, category: r.category, city: r.city, detected, businessType: saved?.businessType || detected.type, confirmed: saved ? { by: saved.confirmedBy, at: saved.confirmedAt } : null };
  });
  return { businessTypes, modules, requests, pricingState: welcome.pricingState };
}

export async function saveModuleTypePrice(request: Request, raw: unknown) {
  const workspace = await workspaceAdmin(request), input = validateTypePriceInput(raw), db = getDb();
  const where = and(eq(moduleBusinessPrices.workspaceId, workspace.id), eq(moduleBusinessPrices.moduleId, input.moduleId), eq(moduleBusinessPrices.businessType, input.businessType));
  if (input.amount === 'reset') { await db.delete(moduleBusinessPrices).where(where); return modulePricingState(request); }
  const amountCents = input.amount === null ? null : Math.round(input.amount * 100), updatedAt = new Date().toISOString(), updatedBy = actorFromRequest(request);
  await db.insert(moduleBusinessPrices).values({ id: 'mbp_' + crypto.randomUUID(), workspaceId: workspace.id, moduleId: input.moduleId, businessType: input.businessType, amountCents, currency: 'EUR', updatedBy, updatedAt })
    .onConflictDoUpdate({ target: [moduleBusinessPrices.workspaceId, moduleBusinessPrices.moduleId, moduleBusinessPrices.businessType], set: { amountCents, updatedBy, updatedAt } });
  return modulePricingState(request);
}

/** An operator confirms (or changes) the business type detected from a registered request. */
export async function confirmIntakeBusinessType(request: Request, raw: unknown) {
  const workspace = await workspaceAdmin(request), row = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const requestId = String(row.requestId || ''), businessType = row.businessType;
  if (!isBusinessType(businessType)) throw Error('Choose a business type from the list.');
  const intake = await getDb().query.agencyOrderRequests.findFirst({ where: and(eq(agencyOrderRequests.workspaceId, workspace.id), eq(agencyOrderRequests.id, requestId)) });
  if (!intake) throw Error('Choose a registered request in this workspace.');
  const detected = detectBusinessType({ category: intake.category || '', name: intake.businessName || '', website: intake.website || '' });
  const values = { businessType: businessType as BusinessType, detectedType: detected.type, matched: detected.matched || '', confirmedBy: actorFromRequest(request), confirmedAt: new Date().toISOString() };
  await getDb().insert(intakeBusinessTypes).values({ id: 'ibt_' + crypto.randomUUID(), workspaceId: workspace.id, requestId, ...values })
    .onConflictDoUpdate({ target: [intakeBusinessTypes.workspaceId, intakeBusinessTypes.requestId], set: values });
  return modulePricingState(request);
}
