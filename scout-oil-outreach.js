/* RC36 — Outreach & Communication Memory.
   Templates are versioned and immutable; every sent message links back to the
   exact template version that produced it. Reply statistics are computed only
   from recorded sends — a segment with zero sends reports NOT_MEASURED, never 0%. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();

  function createOutreach(deps) {
    const { store, ledger, now = () => Date.now() } = deps || {};
    if (!store || !ledger) throw new Error('createOutreach: store and ledger are required');

    function createTemplate(input) {
      const name = t(input?.name);
      const subject = t(input?.subjectTemplate);
      const body = t(input?.bodyTemplate);
      if (!name || !subject || !body) throw new Error('createTemplate: name, subjectTemplate and bodyTemplate are required');
      const id = 'tpl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const declared = Array.isArray(input?.tokens) ? input.tokens.map(t).filter(Boolean) : [];
      /* Every {{TOKEN}} used in the templates must be declared — undeclared tokens
         would silently render as blanks and that is fabrication. */
      const used = new Set();
      for (const m of (subject + '\n' + body).matchAll(/\{\{([A-Z0-9_]+)\}\}/g)) used.add(m[1]);
      const undeclared = [...used].filter(x => !declared.includes(x));
      if (undeclared.length) throw new Error(`createTemplate: undeclared token(s): ${undeclared.join(', ')}`);
      const template = {
        id, name, segmentClass: t(input?.segmentClass) || null,
        channel: t(input?.channel) || 'email',
        subjectTemplate: subject, bodyTemplate: body,
        tokens: declared, version: 1, supersededByVersion: null,
        createdAt: new Date(now()).toISOString()
      };
      store.put('outreachTemplates', template);
      ledger.append({
        type: 'template_created', entityType: 'outreach_template', entityId: id,
        reason: `Template '${name}' created for segment ${template.segmentClass || 'any'}.`,
        payload: { tokens: declared, channel: template.channel }
      });
      return store.get('outreachTemplates', id);
    }

    /* reviseTemplate produces a new immutable version; history stays queryable. */
    function reviseTemplate(templateId, input) {
      const tpl = store.get('outreachTemplates', templateId);
      if (!tpl) throw new Error(`reviseTemplate: template not found: ${templateId}`);
      const next = {
        ...tpl,
        id: templateId, version: tpl.version + 1,
        subjectTemplate: t(input?.subjectTemplate) || tpl.subjectTemplate,
        bodyTemplate: t(input?.bodyTemplate) || tpl.bodyTemplate,
        tokens: Array.isArray(input?.tokens) ? input.tokens.map(t).filter(Boolean) : tpl.tokens,
        updatedAt: new Date(now()).toISOString()
      };
      const used = new Set();
      for (const m of (next.subjectTemplate + '\n' + next.bodyTemplate).matchAll(/\{\{([A-Z0-9_]+)\}\}/g)) used.add(m[1]);
      const undeclared = [...used].filter(x => !next.tokens.includes(x));
      if (undeclared.length) throw new Error(`reviseTemplate: undeclared token(s): ${undeclared.join(', ')}`);
      store.put('outreachTemplates', next);
      ledger.append({
        type: 'template_versioned', entityType: 'outreach_template', entityId: templateId,
        reason: `Template '${tpl.name}' revised to v${next.version}.`, payload: { from: tpl.version, to: next.version }
      });
      return store.get('outreachTemplates', templateId);
    }

    /* render refuses to produce output with missing tokens — a partially filled
       outreach email is a fabricated one. */
    function render(templateId, vars) {
      const tpl = store.get('outreachTemplates', templateId);
      if (!tpl) throw new Error(`render: template not found: ${templateId}`);
      const missing = tpl.tokens.filter(k => {
        const v = vars?.[k];
        return v === undefined || v === null || String(v).trim() === '';
      });
      if (missing.length) throw new Error(`render: missing value(s) for ${missing.join(', ')} — outreach is never sent with blanks.`);
      const fill = (s) => s.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => String(vars[k]));
      return { templateId, version: tpl.version, subject: fill(tpl.subjectTemplate), body: fill(tpl.bodyTemplate) };
    }

    function recordSent(input) {
      const businessId = t(input?.businessId);
      const b = store.get('businesses', businessId);
      if (!b) throw new Error(`recordSent: business not found: ${businessId}`);
      const templateId = t(input?.templateId);
      const tpl = store.get('outreachTemplates', templateId);
      if (!tpl) throw new Error(`recordSent: template not found: ${templateId}`);
      const id = 'out_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const message = {
        id, businessId, contactId: input?.contactId || null,
        templateId, templateVersion: tpl.version,
        proposalId: input?.proposalId || null,
        channel: tpl.channel,
        subject: t(input?.subject), body: t(input?.body),
        sentAt: t(input?.sentAt) || new Date(now()).toISOString(),
        status: 'SENT', response: null, followUpOfId: input?.followUpOfId || null
      };
      if (!message.subject || !message.body) throw new Error('recordSent: subject and body (the rendered snapshot) are required — history must show what was actually sent.');
      store.put('outreachMessages', message);
      ledger.append({
        type: 'outreach_sent', entityType: 'outreach_message', entityId: id, businessId,
        evidenceRefs: [], reason: `Outreach sent via template '${tpl.name}' v${tpl.version}.`,
        payload: { templateId, proposalId: message.proposalId, channel: message.channel }
      });
      return store.get('outreachMessages', id);
    }

    function recordResponse(outreachId, input) {
      const m = store.get('outreachMessages', outreachId);
      if (!m) throw new Error(`recordResponse: message not found: ${outreachId}`);
      const cls = input?.class;
      if (!['POSITIVE', 'NEUTRAL', 'NEGATIVE'].includes(cls)) throw new Error('recordResponse: class must be POSITIVE|NEUTRAL|NEGATIVE');
      if (m.response) throw new Error('recordResponse: a response is already recorded for this message');
      m.response = { class: cls, text: t(input?.text) || null, at: t(input?.at) || new Date(now()).toISOString() };
      m.status = 'RESPONDED';
      store.put('outreachMessages', m);
      ledger.append({
        type: 'outreach_responded', entityType: 'outreach_message', entityId: outreachId, businessId: m.businessId,
        reason: `Response recorded: ${cls}.`, payload: { class: cls }
      });
      return store.get('outreachMessages', outreachId);
    }

    /* stats: reply rates are computed only from recorded sends. Zero sends -> NOT_MEASURED. */
    function stats(opts = {}) {
      let messages = store.list('outreachMessages');
      if (opts.segmentClass) {
        const bizes = store.list('businesses', b => b.identity.segmentClass === opts.segmentClass);
        const ids = new Set(bizes.map(b => b.id));
        messages = messages.filter(m => ids.has(m.businessId));
      }
      if (opts.templateId) messages = messages.filter(m => m.templateId === opts.templateId);
      const sent = messages.length;
      if (!sent) {
        return { measured: false, reason: 'NO_SENDS_RECORDED', sent: 0, responded: 0, positive: 0, replyRate: null, positiveRate: null };
      }
      const responded = messages.filter(m => m.response);
      const positive = responded.filter(m => m.response.class === 'POSITIVE');
      const r4 = x => Math.round(x * 10000) / 10000;
      return {
        measured: true, sent, responded: responded.length, positive: positive.length,
        replyRate: r4(responded.length / sent), positiveRate: r4(positive.length / sent)
      };
    }

    /* segmentPerformance: reply economics per segment class, including converted
       deal values when deals exist. Unmeasured sides are reported, never zero-filled. */
    function segmentPerformance() {
      const classes = new Set(store.list('businesses').map(b => b.identity.segmentClass).filter(Boolean));
      return [...classes].map(segmentClass => {
        const s = stats({ segmentClass });
        const bizes = store.list('businesses', b => b.identity.segmentClass === segmentClass);
        const deals = store.list('deals', d => bizes.some(b => b.id === d.businessId) && d.status === 'ACCEPTED');
        const values = deals.map(d => d.value).filter(v => typeof v === 'number' && isFinite(v));
        return {
          segmentClass,
          replyRate: s.replyRate, positiveRate: s.positiveRate, sent: s.sent,
          measured: s.measured, reason: s.reason || null,
          acceptedDeals: deals.length,
          averageContractValue: values.length ? Math.round((values.reduce((a, v) => a + v, 0) / values.length) * 100) / 100 : null,
          averageContractValueMeasured: values.length > 0
        };
      });
    }

    return Object.freeze({
      kind: 'scout-oil-outreach',
      version: 'rc36-oil-outreach-v1',
      createTemplate, reviseTemplate, render, recordSent, recordResponse, stats, segmentPerformance
    });
  }

  globalThis.ScoutOilOutreachV3600 = Object.freeze({
    version: 'rc36-oil-outreach-v1', createOutreach
  });
})();
