/** Read-only planning catalog; never installs a Growthfinal module. */
import { readFileSync } from 'node:fs';
const read = (file)=>JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const candidates = read('capabilities.json').capabilities;
const existing = read('existing-areas.json').areas;
const engines = read('engines.json').engines;
const byId = new Map(candidates.map((x)=>[
        x.id,
        x
    ]));
const byExisting = new Set(existing);
export function getCatalog() {
    return structuredClone({
        existingAreas: existing,
        candidateCapabilities: candidates,
        engines
    });
}
export function planSelection({ selected, connections = [], runtime = 'node' } = {}) {
    if (!Array.isArray(selected) || !Array.isArray(connections) || ![
        'node',
        'php'
    ].includes(runtime)) throw new Error('invalid selection or runtime');
    const chosen = new Map();
    for (const item of selected){
        if (!item || typeof item.id !== 'string' || chosen.has(item.id)) throw new Error('invalid or duplicate module selection');
        const cap = byId.get(item.id), old = byExisting.has(item.id);
        if (!cap && !old) throw new Error(`unknown capability: ${item.id}`);
        if (![
            'manual',
            'import',
            'connected'
        ].includes(item.mode)) throw new Error(`invalid planned mode: ${item.id}`);
        chosen.set(item.id, {
            id: item.id,
            mode: item.mode,
            kind: cap ? 'candidate' : 'existing-reference',
            status: cap ? runtime === 'node' && item.mode !== 'connected' ? 'manual-workflow-candidate' : 'not-implemented-for-selected-mode-runtime' : 'host-status-unverified'
        });
    }
    const mapped = [];
    for (const link of connections){
        if (!link || !chosen.has(link.from) || !chosen.has(link.to) || link.from === link.to) throw new Error('connection requires two distinct explicitly selected capabilities');
        const a = byId.get(link.from), b = byId.get(link.to);
        if (!a?.optionalBusinessPartners.includes(link.to) && !b?.optionalBusinessPartners.includes(link.from)) throw new Error('connection is not in candidate review contracts');
        const internalPair = byId.has(link.from) && byId.has(link.to);
        if (!internalPair && chosen.get(link.from).mode !== 'connected' && chosen.get(link.to).mode !== 'connected') throw new Error('a planned connected mode must be explicitly selected');
        mapped.push({
            from: link.from,
            to: link.to,
            status: internalPair ? 'manual-reference-candidate' : 'proposed-disabled',
            providerVerified: false
        });
    }
    const blockers = [
        ...chosen.values()
    ].map((x)=>x.kind === 'candidate' ? `${x.id}: selected finite scope requires independent review and actual ${runtime} host/client acceptance; connected provider execution remains disabled` : `${x.id}: current host support and evidence must be checked`);
    return {
        runtime,
        selected: [
            ...chosen.values()
        ],
        connections: mapped,
        autoSelectedBusinessModules: [],
        technicalFoundations: [
            'scoped-authentication',
            'private-storage',
            'data-ownership',
            'audit-and-rights',
            'recovery'
        ],
        activationReady: false,
        blockers
    };
}
