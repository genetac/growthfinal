// Canonical contacts: one row per real person, however they reached the business
// (account, phone order, staff entry). Pure functions only; adapters store the
// result. Matching never merges on a guess: anything unclear goes to a review list.

export type ContactSource = 'user' | 'order' | 'staff' | 'import';

export interface ContactIdentity {
  id: string;
  emailNorm: string | null;
  phoneNorm: string | null;
  userId: string | null;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Lower-case, trimmed. Gmail dots and plus tags are NOT folded here: that is a fraud signal, not an identity rule. */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const e = String(raw ?? '').trim().toLowerCase();
  return EMAIL.test(e) ? e : null;
}

/** Digits only, with Lithuanian national forms (86…, 6…) rewritten to 370…. Returns null when too short to identify anyone. */
export function normalizePhone(raw: string | null | undefined): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 9 && d.startsWith('86')) d = '370' + d.slice(1);
  if (d.length === 8 && d.startsWith('6')) d = '370' + d;
  return d.length >= 8 ? d : null;
}

export type ContactMatch =
  | { kind: 'none' }
  | { kind: 'match'; contactId: string; by: 'user' | 'email' | 'phone' }
  | { kind: 'ambiguous'; contactIds: string[]; reason: 'email_shared' | 'phone_shared' | 'phone_belongs_to_other_email' | 'email_and_phone_disagree' };

export interface Candidate { email?: string | null; phone?: string | null; userId?: string | null }

/**
 * Find the one existing contact a person is, or say why that cannot be decided.
 *  - A signed-in user always resolves to their own contact.
 *  - A matching e-mail wins. If the phone points to a different contact, the two disagree: review.
 *  - A phone-only match is accepted only when the candidate gives no e-mail, or the contact has none.
 *    A different e-mail on the same phone could be a family member sharing a number: review.
 */
export function matchContact(existing: ContactIdentity[], c: Candidate): ContactMatch {
  if (c.userId) {
    const u = existing.filter((x) => x.userId === c.userId);
    if (u.length === 1) return { kind: 'match', contactId: u[0].id, by: 'user' };
    if (u.length > 1) return { kind: 'ambiguous', contactIds: u.map((x) => x.id), reason: 'email_shared' };
  }
  const email = normalizeEmail(c.email), phone = normalizePhone(c.phone);
  const byEmail = email ? existing.filter((x) => x.emailNorm === email) : [];
  const byPhone = phone ? existing.filter((x) => x.phoneNorm === phone) : [];
  if (byEmail.length > 1) return { kind: 'ambiguous', contactIds: byEmail.map((x) => x.id), reason: 'email_shared' };
  if (byEmail.length === 1) {
    const other = byPhone.filter((x) => x.id !== byEmail[0].id);
    if (other.length > 0 && byEmail[0].phoneNorm !== phone) return { kind: 'ambiguous', contactIds: [byEmail[0].id, ...other.map((x) => x.id)], reason: 'email_and_phone_disagree' };
    return { kind: 'match', contactId: byEmail[0].id, by: 'email' };
  }
  if (byPhone.length > 1) return { kind: 'ambiguous', contactIds: byPhone.map((x) => x.id), reason: 'phone_shared' };
  if (byPhone.length === 1) {
    const hit = byPhone[0];
    if (email && hit.emailNorm && hit.emailNorm !== email) return { kind: 'ambiguous', contactIds: [hit.id], reason: 'phone_belongs_to_other_email' };
    return { kind: 'match', contactId: hit.id, by: 'phone' };
  }
  return { kind: 'none' };
}

// ---------------------------------------------------------------------------
// Backfill: build contacts from what a kit already has. Safe to run again: records
// that are already linked are skipped and existing contacts are reused.

export interface BackfillUser { id: string; email: string; name: string; phone?: string | null; createdAt: string }
export interface BackfillOrder { id: string; customerName: string; email?: string | null; phone?: string | null; userId?: string | null; createdAt: string }

export interface ContactDraft { ref: string; name: string; emailNorm: string | null; phoneNorm: string | null; userId: string | null; createdFrom: ContactSource; createdAt: string }
export interface ReviewItem { source: string; candidates: string[]; reason: Extract<ContactMatch, { kind: 'ambiguous' }>['reason'] }
export interface BackfillResult {
  /** Contacts to create. `ref` is a temporary id; links below use it or an existing contact id. */
  contacts: ContactDraft[];
  /** user id -> contact (draft ref or existing id) */
  userLinks: Record<string, string>;
  /** order id -> contact (draft ref or existing id) */
  orderLinks: Record<string, string>;
  /** e-mail or phone an existing or new contact learned from a later record */
  enrich: Record<string, { emailNorm?: string; phoneNorm?: string }>;
  /** Records that could not be tied to exactly one person. They stay unlinked until someone decides. */
  review: ReviewItem[];
  skipped: { source: string; reason: 'no_identifier' }[];
}

export function backfillContacts(input: {
  users: BackfillUser[];
  orders: BackfillOrder[];
  existing?: (ContactIdentity & { name?: string })[];
  /** order ids already linked */
  linkedOrders?: Set<string>;
}): BackfillResult {
  const contacts: ContactDraft[] = [];
  const pool: ContactIdentity[] = (input.existing ?? []).map((c) => ({ id: c.id, emailNorm: c.emailNorm, phoneNorm: c.phoneNorm, userId: c.userId }));
  const result: BackfillResult = { contacts, userLinks: {}, orderLinks: {}, enrich: {}, review: [], skipped: [] };
  const add = (d: Omit<ContactDraft, 'ref'>) => {
    const ref = `new:${contacts.length + 1}`;
    contacts.push({ ref, ...d });
    pool.push({ id: ref, emailNorm: d.emailNorm, phoneNorm: d.phoneNorm, userId: d.userId });
    return ref;
  };
  const learn = (id: string, email: string | null, phone: string | null) => {
    const p = pool.find((x) => x.id === id)!;
    const d = contacts.find((x) => x.ref === id);
    if (!p.emailNorm && email) { p.emailNorm = email; if (d) d.emailNorm = email; else (result.enrich[id] ??= {}).emailNorm = email; }
    if (!p.phoneNorm && phone) { p.phoneNorm = phone; if (d) d.phoneNorm = phone; else (result.enrich[id] ??= {}).phoneNorm = phone; }
  };

  for (const u of [...input.users].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
    if (pool.some((p) => p.userId === u.id)) { result.userLinks[u.id] = pool.find((p) => p.userId === u.id)!.id; continue; }
    const email = normalizeEmail(u.email), phone = normalizePhone(u.phone);
    // An existing contact from an earlier phone or e-mail order may already be this user.
    const m = matchContact(pool.filter((p) => p.userId === null), { email: u.email, phone: u.phone });
    if (m.kind === 'ambiguous') { result.review.push({ source: `user:${u.id}`, candidates: m.contactIds, reason: m.reason }); continue; }
    if (m.kind === 'match') {
      const p = pool.find((x) => x.id === m.contactId)!;
      p.userId = u.id;
      const d = contacts.find((x) => x.ref === p.id);
      if (d) d.userId = u.id; // for an existing contact the adapter attaches the user id from userLinks
      result.userLinks[u.id] = p.id;
      learn(p.id, email, phone);
      continue;
    }
    result.userLinks[u.id] = add({ name: u.name, emailNorm: email, phoneNorm: phone, userId: u.id, createdFrom: 'user', createdAt: u.createdAt });
  }

  for (const o of [...input.orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))) {
    if (input.linkedOrders?.has(o.id)) continue;
    const email = normalizeEmail(o.email), phone = normalizePhone(o.phone);
    if (!o.userId && !email && !phone) { result.skipped.push({ source: `order:${o.id}`, reason: 'no_identifier' }); continue; }
    const m = matchContact(pool, { email: o.email, phone: o.phone, userId: o.userId });
    if (m.kind === 'ambiguous') { result.review.push({ source: `order:${o.id}`, candidates: m.contactIds, reason: m.reason }); continue; }
    if (m.kind === 'match') { result.orderLinks[o.id] = m.contactId; learn(m.contactId, email, phone); continue; }
    result.orderLinks[o.id] = add({ name: o.customerName, emailNorm: email, phoneNorm: phone, userId: null, createdFrom: 'order', createdAt: o.createdAt });
  }
  return result;
}

/** Pairs of contacts that share an e-mail or phone and are therefore worth a human look. */
export function duplicateCandidates(contacts: ContactIdentity[]): { a: string; b: string; by: 'email' | 'phone' }[] {
  const out: { a: string; b: string; by: 'email' | 'phone' }[] = [];
  for (const by of ['email', 'phone'] as const) {
    const groups = new Map<string, string[]>();
    for (const c of contacts) {
      const k = by === 'email' ? c.emailNorm : c.phoneNorm;
      if (k) groups.set(k, [...(groups.get(k) ?? []), c.id]);
    }
    for (const ids of groups.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push({ a: ids[i], b: ids[j], by });
  }
  return out;
}
