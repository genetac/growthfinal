import { readFileSync } from 'node:fs';
import { fields, v, identifier, instant } from './validation.mjs';
import { getBlueprint } from './blueprints.mjs';
const rules = JSON.parse(readFileSync(new URL('../data/release-gates.json', import.meta.url), 'utf8'));
const sha = (x, k)=>{
    if (typeof x !== 'string' || !/^[a-f0-9]{64}$/.test(x)) throw new Error(`${k}: SHA-256 required`);
};
export function evaluateReleaseReadiness({ moduleId, mode, context, receipts = [], nowMs = Date.now() }) {
    getBlueprint(moduleId);
    v.enum('manual', 'import', 'connected')(mode, 'mode');
    fields(context, {
        codeSha256: sha,
        hostBuildSha256: sha,
        configurationSha256: sha,
        runtimeProfile: v.text,
        jurisdictionRef: v.id
    });
    if (!Array.isArray(receipts) || receipts.length > 1000) throw new Error('bounded receipt array required');
    const required = [
        ...rules.common,
        ...rules.specialist[moduleId] ?? [],
        ...mode === 'import' ? rules.import : []
    ];
    const blockers = [];
    if (context.runtimeProfile !== 'node24-linux-local-sqlite') blockers.push('runtime-not-implemented-or-verified');
    if (mode === 'connected') blockers.push('connected-provider-implementation-not-supplied');
    const gates = required.map((gateId)=>{
        const candidates = receipts.filter((r)=>r?.gateId === gateId && r.moduleId === moduleId && r.mode === mode && r.context?.codeSha256 === context.codeSha256 && r.context?.hostBuildSha256 === context.hostBuildSha256 && r.context?.configurationSha256 === context.configurationSha256 && r.context?.runtimeProfile === context.runtimeProfile && r.context?.jurisdictionRef === context.jurisdictionRef);
        let latest = null;
        for (const r of candidates){
            try {
                identifier(r.reviewerRef);
                identifier(r.evidenceRef);
                const time = instant(r.recordedAt);
                if (time > nowMs) continue;
                if (!latest || time > instant(latest.recordedAt)) latest = r;
                else if (time === instant(latest.recordedAt)) latest = {
                    ...r,
                    result: 'ambiguous'
                };
            } catch  {
                continue;
            }
        }
        let status = 'missing';
        if (latest) {
            try {
                if (latest.evidenceClass !== 'live-operator-reported') status = 'controlled-or-unqualified';
                else if (instant(latest.validUntil) < nowMs) status = 'expired';
                else status = latest.result === 'pass' ? 'pass' : latest.result === 'fail' ? 'failed' : 'ambiguous';
            } catch  {
                status = 'invalid';
            }
        }
        if (status !== 'pass') blockers.push(`${gateId}:${status}`);
        return {
            gateId,
            status,
            evidenceRef: latest?.evidenceRef ?? null,
            reviewerRef: latest?.reviewerRef ?? null
        };
    });
    return {
        moduleId,
        mode,
        context,
        gates,
        blockers,
        readyForSelectedFiniteScope: blockers.length === 0,
        fullBusinessCapabilityImplemented: false,
        externalEffectsEnabled: false,
        activationPerformed: false,
        assurance: 'Operator references require independent review; this evaluator cannot authenticate the underlying human/provider facts.'
    };
}
