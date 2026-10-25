/** Plain-language projection only. Original evidence and exports stay intact. */
export function structuredValue(value: unknown): unknown {
  if (typeof value !== 'string' || !/^[\s]*[\[{]/.test(value)) return value;
  try { return JSON.parse(value); } catch { return value; }
}
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const label = (key: string) => key.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[._-]/g,' ');
export function evidenceReading(field: string, value: unknown, provenance = '') {
  const parsed = structuredValue(value), row = record(parsed);
  const internal = /^(market\.memory|strategy\.)/i.test(field) || provenance === 'calculated';
  if (/market[. _-]?memory/i.test(field)) {
    const history = record(row.localHistory), samples = count(history.runCount), patterns = count(record(row.categoryMemory).eligiblePatternCount);
    return { title:'What previous research tells us', summary:samples ? `${samples} saved monitoring runs are available. The recorded trend is ${String(history.trend || 'not measured').replaceAll('-',' ')}.` : 'There is no monitoring history for this business yet.', details:[patterns ? `${patterns} qualified aggregate patterns are available for comparison.` : 'There are no qualified comparison patterns yet.', row.currentActionMemory && record(row.currentActionMemory).status === 'no-current-action' ? 'No approved next action is available to compare with past outcomes.' : 'Past results can inform a review; they do not prove a future outcome.'], next:samples ? 'Review changes across dated runs before drawing conclusions.' : 'Complete a baseline, implement an approved change, then collect a later monitoring run.', internal:true };
  }
  if (/strategy\.compiler\.run/i.test(field)) {
    const opportunities = count(row.opportunityCount), missing = Array.isArray(row.missingEvidence) ? row.missingEvidence.map(String) : [];
    return { title:'Recommended action readiness', summary:opportunities ? `${opportunities} opportunities matched the saved evidence.` : 'No action has enough supporting evidence to become the recommended next action yet.', details:missing.map(item=>/economics|constraint/i.test(item)?'Add your business goals, capacity and economics if you want commercial priorities.':/Search Console/i.test(item)?'Connect Search Console to use actual search queries, pages and click-through rates.':item), next:opportunities ? 'Review the priorities and approve an action before implementation.' : 'You can use the website and content proposals now. Add missing evidence to unlock stronger priorities.', internal:true };
  }
  if (/strategy\.next[ _]?best[ _]?action/i.test(field)) {
    const action = record(row.action);
    return { title:'Your next evidence-based action', summary:row.action ? String(action.title || action.label || 'An action is available for review.') : 'No next action has been selected yet.', details:[], next:row.action ? 'Review its evidence and required approvals in the growth plan.' : 'Review the plan proposals and complete the missing research steps.', internal:true };
  }
  if (parsed && typeof parsed === 'object') {
    const detail = ['summary','detail','message','note','reason','status'].map(key=>row[key]).filter(item=>typeof item==='string'&&item).map(String);
    const facts = Object.entries(row).filter(([key,item])=>!/(boundary|version|hash|^id$|Id$|sourceRefs)/i.test(key)&&['string','number','boolean'].includes(typeof item)).slice(0,6).map(([key,item])=>`${label(key)}: ${String(item).replaceAll('-',' ')}`);
    return {title:label(field),summary:detail[0] || (Array.isArray(parsed)?`${parsed.length} saved entries are available.`:facts[0] || 'A structured research record is saved.'),details:detail.length?detail.slice(1):facts.slice(1),next:'',internal};
  }
  return { title:label(field), summary:String(parsed ?? 'Not recorded'), details:[] as string[], next:'', internal };
}
