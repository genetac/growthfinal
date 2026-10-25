/*
 * v0.47 — Mobile prospecting helpers.
 *
 * Pure, dependency-free helpers used by Lead Desk. They deliberately prepare
 * user-initiated contact intents only: opening a phone/email/message app is not
 * recorded as a completed call or sent message. Public contact provenance is
 * preserved so the operator can review the source before outreach.
 */

const clean = (value, limit = 1200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);
const normalizeCountry = (value = '') => clean(value, 80).toLowerCase();

export function normalizeEmail(value = '') {
  const email = clean(value, 320).toLowerCase().replace(/^mailto:/i, '').split(/[?&#]/)[0];
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : '';
}

export function normalizePhone(value = '') {
  const raw = clean(value, 100).replace(/^tel:/i, '').split(/[?&#]/)[0];
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  const international = /^\+/.test(raw) ? `+${digits}` : /^00/.test(raw) ? `+${digits.slice(2)}` : raw;
  return clean(international, 40);
}

function contactKey(kind, value) {
  return kind === 'email' ? normalizeEmail(value) : normalizePhone(value).replace(/\D/g, '');
}

function contactPriority(contact = {}) {
  const source = `${contact.label || ''} ${contact.sourceKind || ''}`.toLowerCase();
  const scope = String(contact.scope || '').toLowerCase();
  let score = 0;
  if (contact.kind === 'email' && /info|hello|contact|office|booking|reservation|sales|support|team|uzsakymai/.test(String(contact.value || '').split('@')[0])) score += 25;
  if (scope === 'general-business') score += 22;
  if (/google maps|maps/.test(source)) score += 18;
  if (/website|public business|rekvizitai/.test(source)) score += 14;
  if (scope === 'explicit-published-role') score += 4; // usable, but below general business contacts.
  if (/owner|savinink|manager|vadov|director/.test(source)) score -= 4;
  if (contact.savedByOperator) score += 30;
  return score;
}

function asContact(kind, source = {}, fallback = {}) {
  const value = kind === 'email' ? normalizeEmail(source?.value || source) : normalizePhone(source?.value || source);
  if (!value) return null;
  return {
    kind,
    value,
    label: clean(source?.label || source?.role || fallback.label || (kind === 'email' ? 'Public business email' : 'Public business phone'), 180),
    scope: clean(source?.scope || fallback.scope || 'general-business', 80),
    sourceUrl: clean(source?.sourceUrl || fallback.sourceUrl || '', 1500),
    evidenceState: clean(source?.evidenceState || fallback.evidenceState || 'observed', 60),
    savedByOperator: Boolean(fallback.savedByOperator),
    sourceKind: clean(fallback.sourceKind || '', 80)
  };
}

export function collectPublicContacts(item = {}, workflow = {}) {
  const collected = [];
  const add = (contact) => { if (contact) collected.push(contact); };

  if (workflow?.contactEmail) add(asContact('email', workflow.contactEmail, {
    label: 'Saved lead business email', scope: 'general-business', savedByOperator: true, sourceKind: 'workflow'
  }));
  if (workflow?.contactPhone) add(asContact('phone', workflow.contactPhone, {
    label: 'Saved lead business phone', scope: 'general-business', savedByOperator: true, sourceKind: 'workflow'
  }));

  if (item?.phone) add(asContact('phone', item.phone, {
    label: 'Google Maps business phone', scope: 'general-business', sourceUrl: item.mapsUrl || '', sourceKind: 'maps'
  }));

  for (const contact of Array.isArray(item?.contacts) ? item.contacts : []) {
    if (!['phone', 'email'].includes(String(contact?.kind || ''))) continue;
    add(asContact(contact.kind, contact, { sourceKind: 'captured-contact' }));
  }

  for (const contact of Array.isArray(item?.registryEvidence?.contacts) ? item.registryEvidence.contacts : []) {
    if (!['phone', 'email'].includes(String(contact?.kind || ''))) continue;
    add(asContact(contact.kind, contact, { sourceKind: 'registry' }));
  }

  const suggestions = item?.companyResearch?.suggestions || {};
  for (const email of Array.isArray(suggestions.emails) ? suggestions.emails : []) add(asContact('email', email, { sourceKind: 'company-research' }));
  for (const phone of Array.isArray(suggestions.phones) ? suggestions.phones : []) add(asContact('phone', phone, { sourceKind: 'company-research' }));

  const deduped = new Map();
  for (const contact of collected) {
    const key = `${contact.kind}:${contactKey(contact.kind, contact.value)}`;
    if (!key.split(':')[1]) continue;
    const prior = deduped.get(key);
    if (!prior || contactPriority(contact) > contactPriority(prior)) deduped.set(key, contact);
  }
  const contacts = [...deduped.values()].sort((a, b) => contactPriority(b) - contactPriority(a));
  return {
    contacts,
    emails: contacts.filter((contact) => contact.kind === 'email'),
    phones: contacts.filter((contact) => contact.kind === 'phone'),
    preferredEmail: contacts.find((contact) => contact.kind === 'email') || null,
    preferredPhone: contacts.find((contact) => contact.kind === 'phone') || null
  };
}

function uniqueFindings(item = {}) {
  const output = [];
  const seen = new Set();
  const add = (value) => {
    const finding = clean(value, 260).replace(/[.;]+$/, '');
    const key = finding.toLowerCase();
    if (!finding || finding.length < 6 || seen.has(key)) return;
    seen.add(key); output.push(finding);
  };

  const noWebsite = !clean(item?.mapsWebsite || item?.suggestedWebsite || item?.website, 1000);
  if (noWebsite) add('Google Maps profilyje neužfiksuota veikianti verslo svetainė');
  for (const field of Array.isArray(item?.gbpAudit?.missingFields) ? item.gbpAudit.missingFields : []) {
    const labels = { website:'svetainė', hours:'darbo laikas', phone:'telefono numeris', reviews:'atsiliepimų signalas', category:'kategorija' };
    add(`Google verslo profilyje trūksta arba nebuvo užfiksuota: ${labels[field] || field}`);
  }
  for (const issue of Array.isArray(item?.opportunityScore?.reasons) ? item.opportunityScore.reasons : []) add(issue);
  for (const issue of Array.isArray(item?.seoAudit?.issues) ? item.seoAudit.issues : []) add(issue);
  for (const issue of Array.isArray(item?.pageSpeed?.issues) ? item.pageSpeed.issues : []) add(issue);
  return output.slice(0, 3);
}

function isLithuanian(item = {}) {
  const country = normalizeCountry(item?.country || item?.registryEvidence?.jurisdiction || '');
  const text = `${country} ${item?.address || ''} ${item?.phone || ''} ${item?.mapsUrl || ''}`;
  return country === 'lt' || /lithuania|lietuva|\+370|google\.lt|[ĄČĘĖĮŠŲŪŽąčęėįšųūž]/i.test(text);
}

function englishFindings(item = {}) {
  const output = [];
  const seen = new Set();
  const add = (value) => { const text = clean(value, 260).replace(/[.;]+$/, ''); const key = text.toLowerCase(); if (text.length >= 6 && !seen.has(key)) { seen.add(key); output.push(text); } };
  if (!clean(item?.mapsWebsite || item?.suggestedWebsite || item?.website, 1000)) add('no working business website was captured from the Google Maps profile');
  for (const field of Array.isArray(item?.gbpAudit?.missingFields) ? item.gbpAudit.missingFields : []) add(`the captured Google Business Profile is missing or did not expose ${field}`);
  for (const issue of Array.isArray(item?.opportunityScore?.reasons) ? item.opportunityScore.reasons : []) add(issue);
  for (const issue of Array.isArray(item?.seoAudit?.issues) ? item.seoAudit.issues : []) add(issue);
  for (const issue of Array.isArray(item?.pageSpeed?.issues) ? item.pageSpeed.issues : []) add(issue);
  return output.slice(0, 3);
}

export function buildDeterministicOutreach(item = {}) {
  const name = clean(item?.name || 'jūsų verslas', 180);
  const lt = isLithuanian(item);
  if (lt) {
    const findings = uniqueFindings(item);
    const bullets = findings.length ? `\n\nTrumpai užfiksavau:\n${findings.map((entry) => `• ${entry}`).join('\n')}` : '';
    const first = findings[0] || 'kelias konkrečias vietas, kurias būtų verta patikrinti';
    return {
      language: 'lt',
      subject: `Trumpa idėja dėl ${name}`,
      emailBody: `Sveiki,\n\nperžiūrėjau viešai matomą „${name}“ informaciją Google Maps ir, kai buvo prieinama, svetainėje.${bullets}\n\nJei aktualu, galiu atsiųsti trumpą auditą su šaltiniais ir parodyti, ką pirmiausia būtų verta sutvarkyti. Be įsipareigojimų.\n\nPagarbiai`,
      messageBody: `Sveiki, peržiūrėjau viešą „${name}“ Google Maps / svetainės informaciją ir užfiksavau ${first}. Jei norite, galiu atsiųsti trumpą auditą su šaltiniais ir konkrečiais pataisymais.`,
      callOpener: `Sveiki, trumpai — peržiūrėjau viešą „${name}“ Google Maps profilį ir svetainę. Užfiksavau ${first}. Ar galėčiau per minutę pasakyti, ką pirmiausia siūlyčiau sutvarkyti?`,
      findings
    };
  }
  const findings = englishFindings(item);
  const bullets = findings.length ? `\n\nI captured:\n${findings.map((entry) => `• ${entry}`).join('\n')}` : '';
  const first = findings[0] || 'a few specific areas worth checking';
  return {
    language: 'en',
    subject: `A quick idea for ${name}`,
    emailBody: `Hi,\n\nI reviewed the public Google Maps information for ${name} and, where available, the website.${bullets}\n\nIf useful, I can send a short source-linked audit and show you the first changes I would prioritize. No obligation.\n\nBest regards`,
    messageBody: `Hi, I reviewed the public Google Maps / website information for ${name} and noticed ${first}. If useful, I can send a short source-linked audit with the exact fixes I would prioritize.`,
    callOpener: `Hi — I reviewed the public Google Maps profile and website for ${name} and noticed ${first}. Could I take one minute to explain what I would prioritize first?`,
    findings
  };
}

export function buildMailtoHref(email, subject, body) {
  const target = normalizeEmail(email);
  if (!target) return '';
  return `mailto:${target}?subject=${encodeURIComponent(clean(subject, 220))}&body=${encodeURIComponent(String(body || '').slice(0, 12000))}`;
}

export function buildTelHref(phone) {
  const target = normalizePhone(phone);
  return target ? `tel:${target.replace(/[^+\d]/g, '')}` : '';
}

export function buildSmsHref(phone, body = '') {
  const target = normalizePhone(phone);
  return target ? `sms:${target.replace(/[^+\d]/g, '')}?body=${encodeURIComponent(String(body || '').slice(0, 1400))}` : '';
}

export function buildWhatsAppHref(phone, body = '') {
  const target = normalizePhone(phone);
  if (!target) return '';
  const raw = clean(phone, 100);
  const digits = target.replace(/\D/g, '');
  const clearlyInternational = /^\+/.test(raw) || /^00/.test(raw) || digits.length >= 11;
  if (!clearlyInternational) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(String(body || '').slice(0, 4000))}`;
}
