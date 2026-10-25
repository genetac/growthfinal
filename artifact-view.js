const params = new URLSearchParams(location.search);
const leadId = params.get('leadId') || '';
const jobId = params.get('jobId') || '';
let artifactJob = null;
let artifactLead = null;

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const typeOf = (job = {}) => {
  const raw = String(job.type || job.jobType || job.artifactType || '').toLowerCase();
  return raw.includes('pitch') ? 'pitch' : (raw.includes('brief') || raw.includes('sales') ? 'brief' : (raw.includes('schema') ? 'schema' : ''));
};
const labelOf = (job = {}) => typeOf(job) === 'pitch' ? 'Pitch deck' : typeOf(job) === 'brief' ? 'Sales brief' : 'Schema draft';
const resultOf = (job = {}) => String(job.result ?? job.output ?? job.content ?? job.artifact?.content ?? '');
const slug = (value) => String(value || 'lead').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-+|-+$/g,'').toLowerCase() || 'lead';
function filename(){ return `${slug(artifactLead?.name || artifactJob?.businessName)}-${typeOf(artifactJob) === 'pitch' ? 'pitch-deck' : 'sales-brief'}.html`; }
function standaloneHtml(){
  const raw = resultOf(artifactJob);
  if (!raw.trim()) throw new Error('The saved deliverable has no HTML output.');
  // B0 §C.2.5: prepend a strict Content-Security-Policy meta tag to the
  // artifact HTML. This blocks script execution entirely while preserving
  // inline styles and images. The iframe already has
  // sandbox="allow-scripts allow-popups allow-downloads" (no
  // allow-same-origin, so the iframe gets an opaque origin and can't
  // access parent DOM/cookies/storage), but defense-in-depth says we
  // should also block script execution at the CSP level so a malicious
  // or hallucinated <script> tag in the AI-generated content can't run.
  // The CSP is prepended ONLY when the raw HTML doesn't already start
  // with a full <html> document (in which case we wrap it ourselves).
  // If the raw HTML IS a full document, we inject the CSP meta tag
  // right after the opening <head> tag (or prepend it if no <head>).
  const CSP_META = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: https:;">';
  if (/<html[\s>]/i.test(raw)) {
    // Already a full document. Inject CSP into <head> (or create one).
    if (/<head[\s>]/i.test(raw)) {
      return raw.replace(/<head([^>]*)>/i, `<head$1>${CSP_META}`);
    }
    // No <head> — insert one with the CSP right after <html>.
    return raw.replace(/<html([^>]*)>/i, `<html$1><head>${CSP_META}</head>`);
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${CSP_META}<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>${esc((artifactLead?.name || artifactJob?.businessName || 'Lead') + ' — ' + labelOf(artifactJob))}</title><style>body{margin:0;background:#f4f7fb;color:#173d65;font:15px/1.55 Inter,system-ui,sans-serif}.artifact-wrap{max-width:1100px;margin:0 auto;padding:26px 18px}</style></head><body><main class="artifact-wrap">${raw}</main></body></html>`;
}
function stripHtml(html){ const doc = new DOMParser().parseFromString(String(html||''), 'text/html'); return (doc.body?.innerText || doc.body?.textContent || '').replace(/\n{3,}/g,'\n\n').trim(); }
function briefParts(){
  const doc = new DOMParser().parseFromString(resultOf(artifactJob), 'text/html');
  const cards = [...doc.querySelectorAll('.card')];
  const emailCard = cards.find((node) => /suggested outreach email/i.test(node.querySelector('h2')?.textContent || ''));
  const callCard = cards.find((node) => /discovery questions/i.test(node.querySelector('h2')?.textContent || ''));
  const emailText = emailCard?.innerText || stripHtml(resultOf(artifactJob));
  const subjectMatch = emailText.match(/Subject:\s*([^\n]+)/i);
  const subject = subjectMatch?.[1]?.trim() || `A quick idea for ${artifactLead?.name || artifactJob?.businessName || 'your business'}`;
  const body = emailText.replace(/^[\s\S]*?Subject:\s*[^\n]+\n?/i,'').replace(/Follow-up sequence[\s\S]*$/i,'').trim();
  const callText = callCard?.innerText || '';
  const opener = (callText.match(/Opening message\s*\/\s*call script\s*\n([\s\S]*?)(?:\n\n|$)/i)?.[1] || callText).trim();
  return { email:`Subject: ${subject}\n\n${body || emailText}`, opener:opener || callText || 'No call opener was found in this brief.' };
}
async function copy(text, button, label){
  try{ await navigator.clipboard.writeText(String(text || '')); button.textContent='Copied'; setTimeout(()=>button.textContent=label,1400); }
  catch(_){ button.textContent='Copy failed'; setTimeout(()=>button.textContent=label,1600); }
}
function download(){
  try{ const blob=new Blob([standaloneHtml()],{type:'text/html;charset=utf-8'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename(); document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),3500); }
  catch(error){ alert(error?.message || 'Could not download this deliverable.'); }
}
function render(){
  const type = typeOf(artifactJob);
  if (!['pitch','brief'].includes(type)) throw new Error('Only saved Pitch Deck and Sales Brief artifacts can be opened here.');
  const name = artifactLead?.name || artifactJob.businessName || 'Lead';
  $('#artifactTitle').textContent = `${name} — ${labelOf(artifactJob)}`;
  $('#artifactMeta').textContent = `${artifactJob.provider || 'saved'} · ${artifactJob.model || 'generated'} · completed ${artifactJob.completedAt ? new Date(artifactJob.completedAt).toLocaleString() : 'recently'}`;
  document.title = `${name} — ${labelOf(artifactJob)}`;
  const app=$('#app'); app.replaceChildren();
  const frame=document.createElement('iframe'); frame.className='frame'; frame.title=labelOf(artifactJob); frame.setAttribute('sandbox','allow-scripts allow-popups allow-downloads'); frame.srcdoc=standaloneHtml(); app.append(frame);
  $('#downloadBtn').hidden=false;
  if(type==='brief'){
    $('#copyEmailBtn').hidden=false; $('#copyOpenerBtn').hidden=false;
    $('#copyEmailBtn').onclick=()=>copy(briefParts().email,$('#copyEmailBtn'),'Copy email');
    $('#copyOpenerBtn').onclick=()=>copy(briefParts().opener,$('#copyOpenerBtn'),'Copy call opener');
  }
}
async function load(){
  try{
    if(!leadId || !jobId) throw new Error('This deliverable link is incomplete. Open it again from the live dossier or Lead Desk.');
    const response=await chrome.runtime.sendMessage({type:'get-live-dossier',leadId});
    if(!response?.ok) throw new Error(response?.error || 'The lead could not be loaded.');
    artifactLead=response.item || {};
    artifactJob=(response.jobs || []).find((job)=>String(job.id)===String(jobId));
    if(!artifactJob) throw new Error('This saved deliverable was not found for the current lead.');
    render();
  }catch(error){ $('#app').innerHTML=`<section class="notice"><b>Deliverable unavailable</b><p>${esc(error?.message || String(error))}</p></section>`; }
}
$('#downloadBtn').addEventListener('click',download);
$('#printBtn').addEventListener('click',()=>window.print());
$('#openDossierBtn').addEventListener('click',()=>{ if(!leadId) return; const url=chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId)}&focusJob=${encodeURIComponent(jobId)}`); if(chrome.tabs?.create) chrome.tabs.create({url}).catch(()=>location.href=url); else location.href=url; });
load();
