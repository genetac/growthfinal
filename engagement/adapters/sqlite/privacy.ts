// Privacy and operations support (plan Phase 11): everything the programs hold about one person, for an access request,
// and an integrity check an operator runs after a restore, an update or when something looks wrong. Both read only.
// The PHP kit has the same queries (Engagement/PrivacyStore.php) over the same schema, so both kits give the same answer.

import { checkAccount, type ShortfallPolicy } from '../../packages/engagement-core/src/index.ts';
import type { SqliteEngagement } from './store.ts';
import { ContactStore, CONTACT_FAMILY_SQL } from './contacts.ts';

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? null : String(v));
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export class PrivacyStore {
  engine: SqliteEngagement;
  constructor(engine: SqliteEngagement) { this.engine = engine; }
  private get db() { return this.engine.db; }
  private get tenant() { return this.engine.tenant; }

  /** Follow all valid merges; invalid or cyclic chains never return a partial survivor. */
  survivor(contactId: string): string | null {
    return new ContactStore(this.engine).resolve(contactId)?.id ?? null;
  }

  /**
   * Everything the customer value programs hold about one person: the contact, every consent record, accounts and their
   * full ledgers, rewards used, referrals both ways, tiers, staff-recorded activities and whether newsletters are blocked.
   * Addresses on the newsletter block list are stored only as hashes, so the answer is yes or no.
   */
  exportContact(contactId: string, blockedFromNewsletters: boolean | null) {
    // A merge or erasure in another process must not split one export across states.
    return this.engine.tx(() => this.exportContactInside(contactId, blockedFromNewsletters));
  }

  private exportContactInside(contactId: string, blockedFromNewsletters: boolean | null) {
    const id = this.survivor(contactId);
    if (!id) return null;
    const c = this.db.prepare('SELECT * FROM eng_contacts WHERE id = ? AND tenant_id = ?').get(id, this.tenant) as Row;
    const family = new ContactStore(this.engine).family(id);
    const merged = family.ids.filter((member) => member !== id);
    const ids = new Set(family.ids);
    // A recursive query avoids SQLite's bind-variable limit for large merge families.
    const scope = `${CONTACT_FAMILY_SQL}, person_accounts(id) AS (SELECT id FROM eng_accounts WHERE tenant_id = ? AND subject_type = 'contact' AND subject_id IN (SELECT id FROM contact_family)) `;
    const query = (sql: string, ...args: string[]) => this.db.prepare(scope + sql).all(id, this.tenant, this.tenant, ...args) as Row[];
    const accounts = query(`SELECT a.id, p.key AS program, a.status, a.balance, a.held, a.debt, a.opened_at, a.consent_version, a.consent_at, a.adult_confirmed_at, a.last_activity_at FROM eng_accounts a JOIN eng_programs p ON p.id = a.program_id WHERE a.tenant_id = ? AND a.id IN (SELECT id FROM person_accounts) ORDER BY a.opened_at, a.id`, this.tenant);
    return {
      schema: 1 as const,
      contact: { id, name: String(c.name), email: s(c.email_norm), phone: s(c.phone_norm), userId: s(c.user_id), createdAt: String(c.created_at), pseudonymizedAt: s(c.pseudonymized_at), mergedFrom: merged },
      mergedContacts: query(`SELECT id, name, email_norm, phone_norm, user_id, created_from, created_at, pseudonymized_at FROM eng_contacts WHERE tenant_id = ? AND id IN (SELECT id FROM contact_family) AND id <> ? ORDER BY id`, this.tenant, id).map((r) => ({ id: String(r.id), name: String(r.name), email: s(r.email_norm), phone: s(r.phone_norm), userId: s(r.user_id), createdFrom: String(r.created_from), createdAt: String(r.created_at), pseudonymizedAt: s(r.pseudonymized_at) })),
      links: query(`SELECT source_type, source_id FROM eng_contact_links WHERE tenant_id = ? AND contact_id IN (SELECT id FROM contact_family) ORDER BY source_type, source_id`, this.tenant).map((r) => ({ type: String(r.source_type), id: String(r.source_id) })),
      consents: query(`SELECT purpose, state, version, source, at FROM eng_consents WHERE tenant_id = ? AND contact_id IN (SELECT id FROM contact_family) ORDER BY at, id`, this.tenant).map((r) => ({ purpose: String(r.purpose), state: String(r.state), version: String(r.version), source: String(r.source), at: String(r.at) })),
      accounts: accounts.map((r) => ({ id: String(r.id), program: String(r.program), status: String(r.status), balance: Number(r.balance), held: Number(r.held), debt: Number(r.debt), joinedAt: s(r.opened_at), consentVersion: s(r.consent_version), consentAt: s(r.consent_at), adultConfirmedAt: s(r.adult_confirmed_at), lastActivityAt: s(r.last_activity_at) })),
      entries: query(`SELECT account_id, kind, delta, balance_after, note, source_type, source_id, at FROM eng_entries WHERE tenant_id = ? AND account_id IN (SELECT id FROM person_accounts) ORDER BY account_id, seq`, this.tenant).map((r) => ({ account: String(r.account_id), kind: String(r.kind), delta: Number(r.delta), balanceAfter: Number(r.balance_after), note: s(r.note), source: r.source_type ? `${r.source_type}:${r.source_id}` : null, at: String(r.at) })),
      redemptions: query(`SELECT r.account_id, w.name, r.cost, r.state, r.reference, r.at FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id WHERE r.tenant_id = ? AND r.account_id IN (SELECT id FROM person_accounts) ORDER BY r.at, r.id`, this.tenant).map((r) => ({ account: String(r.account_id), reward: String(r.name), cost: Number(r.cost), state: String(r.state), reference: s(r.reference), at: String(r.at) })),
      referrals: query(`SELECT referrer_contact_id, referee_contact_id, state, issued_at, rewarded_at FROM eng_referrals WHERE tenant_id = ? AND (referrer_contact_id IN (SELECT id FROM contact_family) OR referee_contact_id IN (SELECT id FROM contact_family)) ORDER BY issued_at, id`, this.tenant).map((r) => ({ role: ids.has(String(r.referrer_contact_id)) ? 'referrer' : 'referred', state: String(r.state), at: String(r.issued_at), rewardedAt: s(r.rewarded_at) })),
      tiers: query(`SELECT account_id, tier, period_ends_at, pending_tier FROM eng_tier_states WHERE tenant_id = ? AND account_id IN (SELECT id FROM person_accounts) ORDER BY account_id`, this.tenant).map((r) => ({ account: String(r.account_id), tier: s(r.tier), periodEndsAt: String(r.period_ends_at), pendingTier: s(r.pending_tier) })),
      manualActivities: query(`SELECT kind, reference, amount_minor, state, occurred_at, at FROM eng_manual_activities WHERE tenant_id = ? AND contact_id IN (SELECT id FROM contact_family) ORDER BY at, id`, this.tenant).map((r) => ({ kind: String(r.kind), reference: String(r.reference), amountMinor: n(r.amount_minor), state: String(r.state), occurredAt: String(r.occurred_at), at: String(r.at) })),
      newsletterBlocked: blockedFromNewsletters,
    };
  }

  /** Read-only health of the ledger: SQLite's own check, every account against the ledger invariants, and open work. */
  integrity(shortfall: ShortfallPolicy = 'block') {
    const sqlite = (this.db.prepare('PRAGMA integrity_check').all() as Row[]).map((r) => String(Object.values(r)[0]));
    const fk = (this.db.prepare('PRAGMA foreign_key_check').all() as Row[]).length;
    const ids = (this.db.prepare('SELECT id FROM eng_accounts WHERE tenant_id = ? ORDER BY id').all(this.tenant) as Row[]).map((r) => String(r.id));
    const violations: { account: string; problems: string[] }[] = [];
    for (const id of ids) {
      const v = checkAccount({ ...this.engine.history(id), shortfall });
      if (v.length) violations.push({ account: id, problems: v.map((x) => x.rule) });
    }
    const count = (sql: string) => Number((this.db.prepare(sql).get(this.tenant) as Row).n);
    return {
      ok: sqlite.length === 1 && sqlite[0] === 'ok' && fk === 0 && violations.length === 0,
      sqlite: sqlite.slice(0, 20), foreignKeyProblems: fk,
      accounts: ids.length, violations: violations.slice(0, 50),
      entries: count('SELECT COUNT(*) AS n FROM eng_entries WHERE tenant_id = ?'),
      openAttention: count("SELECT COUNT(*) AS n FROM eng_attention WHERE tenant_id = ? AND state = 'open'"),
      pendingApprovals: count("SELECT COUNT(*) AS n FROM eng_approvals WHERE tenant_id = ? AND state = 'pending'"),
    };
  }
}
