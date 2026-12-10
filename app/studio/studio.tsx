'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AtlasMap } from '../atlas/atlas-map';
import { LeadFinder, type LeadSearchPrefill } from '../leads/lead-finder';
import { VoiceDesk } from '../voice-desk/voice-desk';
import { atlasSelection } from '@/lib/atlas-workspace';
import { moduleDraftStorageKey, normalizeModuleDraft } from '@/lib/module-workspace';
import { industryStarters, solutions } from '@/lib/solution-catalog';
import {
  applyStudioSelection, modulePrice, planStudioMessage, studioPriceCard, STUDIO_MESSAGE_MAX, STUDIO_PLANNER, STUDIO_STARTERS,
  type StudioAction, type StudioCard, type StudioModuleLine, type StudioPanel, type StudioPlan,
} from '@/lib/studio-intelligence';
import './studio.css';

type ChatMessage = { id: string; role: 'user' | 'agent'; text: string; plan?: StudioPlan; note?: string; failed?: boolean };
type ApprovalItem = { approvalId: string; status: string; commandId: string; risk: string; business: { name: string } | null; requestedAt: string; expiresAt: string };
type Approvals = { open: ApprovalItem[]; openTotal: number; viewer: { canApprove: boolean } };
type LeadRun = { id: string; source: string; typeId: string; status: string; detail: string; resultCount: number; newCount: number; createdAt: string };
type LeadOverview = { runs: LeadRun[]; counts: Record<string, number>; budget: { mapSearchesToday: number; mapSearchesPerDay: number; siteChecksToday: number; siteChecksPerDay: number } };
type Work = { approvals: Approvals | 'unavailable' | null; leads: LeadOverview | 'unavailable' | null };

/** Shared with the module workspace, so a selection made here is there too (same browser session). */
const SELECTION_KEY = moduleDraftStorageKey();
const CHAT_KEY = 'growth-studio-chat-v1';
const CHAT_LIMIT = 60;
const PANELS: Array<{ id: StudioPanel; label: string }> = [
  { id: 'map', label: 'Map' }, { id: 'solution', label: 'Solution' }, { id: 'leads', label: 'Leads' }, { id: 'calls', label: 'Calls' }, { id: 'work', label: 'Work' },
];
const WELCOME: ChatMessage = {
  id: 'welcome', role: 'agent',
  text: 'Hi, I am the studio assistant. Tell me about a business and I will suggest modules, show how they connect on the map, price them separately or as one package, and find similar businesses you could offer them to. I only suggest: you choose what goes into the solution.',
};
const titleOf = (id: string) => solutions.find(row => row.id === id)?.title ?? id;
const industryLabel = (id: string | null) => industryStarters.find(row => row.id === id)?.label ?? '';
const when = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(); };

let sequence = 0;
const newId = () => `m${Date.now().toString(36)}${(sequence += 1)}`;
const keep = (list: ChatMessage[]) => [WELCOME, ...list.filter(message => message.id !== 'welcome').slice(-CHAT_LIMIT)];
/** A message restored from session storage; a plan is kept only if it has this planner's shape, so a damaged entry cannot break the page. */
function restoredMessage(value: unknown): ChatMessage | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<ChatMessage>;
  if ((row.role !== 'user' && row.role !== 'agent') || typeof row.text !== 'string' || typeof row.id !== 'string') return null;
  const plan = row.plan;
  const usable = Boolean(plan) && plan!.planner === STUDIO_PLANNER && Array.isArray(plan!.cards) && Array.isArray(plan!.actions) && Boolean(plan!.understood) && Array.isArray(plan!.understood.modules);
  return { id: row.id, role: row.role, text: row.text, plan: usable ? plan : undefined, note: typeof row.note === 'string' ? row.note : undefined, failed: row.failed === true };
}

export function Studio() {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [selection, setSelection] = useState<string[]>([]);
  const [industry, setIndustry] = useState<string | null>(null);
  const [panel, setPanel] = useState<StudioPanel>('map');
  const [focus, setFocus] = useState('website');
  const [prefill, setPrefill] = useState<LeadSearchPrefill | null>(null);
  const [draft, setDraft] = useState('');
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<'chat' | 'panel'>('chat');
  const [work, setWork] = useState<Work>({ approvals: null, leads: null });
  const thread = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => {
      if (disposed) return;
      try {
        const stored = JSON.parse(sessionStorage.getItem(CHAT_KEY) || 'null') as { messages?: unknown[]; industry?: unknown } | null;
        if (stored && Array.isArray(stored.messages)) setMessages(keep(stored.messages.map(restoredMessage).filter((message): message is ChatMessage => message !== null)));
        if (stored && typeof stored.industry === 'string') setIndustry(stored.industry);
        setSelection(normalizeModuleDraft(JSON.parse(sessionStorage.getItem(SELECTION_KEY) || '[]')));
      } catch { /* A damaged entry starts a fresh conversation. */ }
      setReady(true);
    });
    return () => { disposed = true; };
  }, []);
  useEffect(() => {
    if (ready) try { sessionStorage.setItem(CHAT_KEY, JSON.stringify({ messages: messages.filter(message => message.id !== 'welcome'), industry })); } catch { /* Storage full or blocked. */ }
  }, [messages, industry, ready]);
  useEffect(() => {
    if (ready) try { sessionStorage.setItem(SELECTION_KEY, JSON.stringify(selection)); } catch { /* Storage full or blocked. */ }
  }, [selection, ready]);
  useEffect(() => { thread.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  const loadWork = useCallback(async () => {
    const read = async <T,>(url: string) => {
      try { const response = await fetch(url, { cache: 'no-store' }); return response.ok ? await response.json() as T : 'unavailable' as const; } catch { return 'unavailable' as const; }
    };
    const [approvals, leads] = await Promise.all([read<Approvals>('/api/engine-approvals'), read<LeadOverview>('/api/lead-finder')]);
    setWork({ approvals, leads });
  }, []);
  useEffect(() => { void loadWork(); }, [loadWork]);
  useEffect(() => { if (panel === 'work') void loadWork(); }, [panel, loadWork]);

  const automatic = useMemo(() => atlasSelection(selection).auto, [selection]);
  const choose = useCallback((ids: readonly string[]) => setSelection(current => applyStudioSelection(current, { type: 'select', ids: [...ids] })), []);
  const drop = useCallback((ids: readonly string[]) => setSelection(current => applyStudioSelection(current, { type: 'deselect', ids: [...ids] })), []);
  const show = useCallback((id: string) => { setFocus(id); setPanel('map'); setView('panel'); }, []);
  const openPanel = useCallback((next: StudioPanel) => { setPanel(next); setView('panel'); }, []);

  const apply = useCallback((actions: readonly StudioAction[]) => {
    for (const action of actions) {
      if (action.type === 'panel') setPanel(action.panel);
      else if (action.type === 'focus') setFocus(action.id);
      else if (action.type === 'lead-search') setPrefill({ typeId: action.typeId, area: action.area, country: action.country, nonce: Date.now() });
      else setSelection(current => applyStudioSelection(current, action));
    }
  }, []);

  const send = async (raw: string) => {
    const text = raw.trim().slice(0, STUDIO_MESSAGE_MAX);
    if (!text || busy) return;
    setDraft('');
    setMessages(current => keep([...current, { id: newId(), role: 'user', text }]));
    setBusy(true);
    try {
      let plan: StudioPlan;
      let note = '';
      if (useAi) {
        const response = await fetch('/api/studio', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: text, selection, industry, useAi: true }) });
        const result = await response.json().catch(() => ({})) as { plan?: StudioPlan; aiNote?: string; error?: string };
        if (!response.ok || !result.plan) throw new Error(result.error || `The studio answered HTTP ${response.status}.`);
        plan = result.plan;
        note = result.aiNote || '';
      } else {
        plan = planStudioMessage(text, { selection, industry });
      }
      setMessages(current => keep([...current, { id: newId(), role: 'agent', text: plan.reply, plan, note }]));
      // Only a description of the business being planned changes its type; a search for other businesses does not.
      if (plan.understood.intent === 'plan' && plan.understood.industry) setIndustry(plan.understood.industry);
      apply(plan.actions);
    } catch (problem) {
      setMessages(current => keep([...current, { id: newId(), role: 'agent', text: problem instanceof Error ? problem.message : 'The studio could not answer.', failed: true }]));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void send(draft); };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(draft); } };
  const reset = () => { setMessages([WELCOME]); setIndustry(null); };

  const pending = work.approvals && work.approvals !== 'unavailable' ? work.approvals.openTotal : 0;
  const cardProps = { selection, onChoose: choose, onDrop: drop, onShow: show, onPanel: openPanel, onAsk: (text: string) => void send(text) };

  return (
    <main className="studio" data-view={view}>
      <header className="studio-top">
        <Link href="/studio" className="studio-brand" aria-label="Growthfinal Studio"><span aria-hidden="true">G</span><div><strong>Growthfinal Studio</strong><small>ONE ASSISTANT · EVERY MODULE</small></div></Link>
        <div className="studio-context" aria-label="Conversation context">
          {industry && <span className="studio-pill">{industryLabel(industry)}<button type="button" onClick={() => setIndustry(null)} aria-label="Forget the business type">×</button></span>}
          <button type="button" className="studio-pill is-link" onClick={() => openPanel('solution')}>{selection.length} chosen · {automatic.length} added automatically</button>
        </div>
        <nav className="studio-links" aria-label="Other workspaces">
          <Link href="/app">Module workspace</Link><Link href="/leads">Leads</Link><Link href="/admin">Admin</Link>
        </nav>
        <div className="studio-switch" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === 'chat'} onClick={() => setView('chat')}>Chat</button>
          <button type="button" aria-pressed={view === 'panel'} onClick={() => setView('panel')}>Panel</button>
        </div>
      </header>

      <div className="studio-body">
        <section className="studio-chat" aria-label="Assistant">
          <ol className="studio-thread" ref={thread} aria-live="polite">
            {messages.map(message => (
              <li key={message.id} className={'studio-message is-' + message.role + (message.failed ? ' is-failed' : '')}>
                <p>{message.text}</p>
                {message.plan?.cards.map((card, index) => <CardView key={index} card={card} {...cardProps} />)}
                {message.plan && !['help', 'find-leads', 'try-calls'].includes(message.plan.understood.intent) && <Understood plan={message.plan} />}
                {message.note && <p className="studio-note">{message.note}</p>}
              </li>
            ))}
            {busy && <li className="studio-message is-agent is-busy"><p>Thinking…</p></li>}
          </ol>
          {messages.length < 3 && (
            <div className="studio-starters" aria-label="Examples">
              {STUDIO_STARTERS.map(starter => <button type="button" key={starter} onClick={() => void send(starter)}>{starter}</button>)}
            </div>
          )}
          <form className="studio-composer" onSubmit={submit}>
            <label className="studio-visually-hidden" htmlFor="studio-message">Message</label>
            <textarea id="studio-message" value={draft} maxLength={STUDIO_MESSAGE_MAX} rows={2} placeholder="Describe a business, ask to find businesses, or ask what a module does…" onChange={event => setDraft(event.target.value)} onKeyDown={onKey} />
            <div className="studio-composer-bar">
              <label className="studio-ai" title="Requests the built-in planner does not understand go to your AI router, which records and limits the use.">
                <input type="checkbox" checked={useAi} onChange={event => setUseAi(event.target.checked)} />Use my AI router for unclear requests
              </label>
              <button type="button" className="studio-quiet" onClick={reset}>New conversation</button>
              <button type="submit" className="studio-send" disabled={busy || !draft.trim()}>Send</button>
            </div>
          </form>
        </section>

        <aside className="studio-panel" aria-label="Workspace panel">
          <div className="studio-tabs" role="tablist" aria-label="Panel">
            {PANELS.map(item => (
              <button key={item.id} type="button" role="tab" id={'studio-tab-' + item.id} aria-controls={'studio-panel-' + item.id} aria-selected={panel === item.id} onClick={() => setPanel(item.id)}>
                {item.label}
                {item.id === 'solution' && selection.length > 0 && <span className="studio-count">{selection.length}</span>}
                {item.id === 'work' && pending > 0 && <span className="studio-count is-alert">{pending}</span>}
              </button>
            ))}
          </div>
          <div className="studio-tabpanel" role="tabpanel" id={'studio-panel-' + panel} aria-labelledby={'studio-tab-' + panel}>
            {panel === 'map' && (
              <div className="studio-map">
                <FocusBar id={focus} chosen={selection.includes(focus)} automatic={automatic.includes(focus)} onChoose={choose} onDrop={drop} onAsk={text => void send(text)} />
                <AtlasMap explicit={selection} active={focus} onActive={setFocus} audience="admin" businessName={industryLabel(industry) || 'Your business'} caption={false} />
              </div>
            )}
            {panel === 'solution' && <SolutionPanel selection={selection} onDrop={drop} onShow={show} onClear={() => setSelection([])} />}
            {panel === 'leads' && <LeadFinder embedded prefill={prefill} />}
            {panel === 'calls' && <VoiceDesk embedded />}
            {panel === 'work' && <WorkPanel work={work} onRefresh={() => void loadWork()} />}
          </div>
        </aside>
      </div>
    </main>
  );
}

type CardProps = {
  card: StudioCard; selection: readonly string[];
  onChoose: (ids: readonly string[]) => void; onDrop: (ids: readonly string[]) => void; onShow: (id: string) => void;
  onPanel: (panel: StudioPanel) => void; onAsk: (text: string) => void;
};

function CardView({ card, selection, onChoose, onDrop, onShow, onPanel, onAsk }: CardProps) {
  const row = (line: StudioModuleLine) => <ModuleRow key={line.id} line={line} chosen={selection.includes(line.id)} onChoose={onChoose} onDrop={onDrop} onShow={onShow} />;
  if (card.kind === 'modules') {
    const open = card.modules.filter(line => !selection.includes(line.id)).map(line => line.id);
    return (
      <section className="studio-card" aria-label={card.title}>
        <header><strong>{card.title}</strong><span className="studio-tag">Suggestion</span></header>
        <ul className="studio-modules">{card.modules.map(row)}</ul>
        {card.automatic.length > 0 && <p className="studio-small">Also added automatically, because the choices above need them: {card.automatic.map(line => line.title).join(', ')}.</p>}
        <div className="studio-card-actions">
          <button type="button" className="studio-button" disabled={!open.length} onClick={() => onChoose(open)}>{open.length ? `Add ${open.length === card.modules.length ? 'all' : 'the other'} ${open.length}` : 'All added'}</button>
          <button type="button" className="studio-quiet" onClick={() => onPanel('solution')}>See prices</button>
        </div>
      </section>
    );
  }
  if (card.kind === 'lead-search') {
    return (
      <section className="studio-card" aria-label="Lead search">
        <header><strong>Search: {card.typeLabel}{card.area ? ` in ${card.area}` : ''}</strong><span className="studio-tag is-neutral">Ready to run</span></header>
        <p className="studio-small">{card.note}</p>
        <div className="studio-card-actions"><button type="button" className="studio-button" onClick={() => onPanel('leads')}>Open the search in Leads</button></div>
      </section>
    );
  }
  if (card.kind === 'module') {
    const chosen = selection.includes(card.id);
    const links = (label: string, lines: StudioModuleLine[]) => lines.length > 0 && (
      <p className="studio-links-row"><span>{label}</span>{lines.map(line => <button type="button" key={line.id} className="studio-chip" onClick={() => onAsk(`What does ${line.title} connect to?`)}>{line.title}</button>)}</p>
    );
    return (
      <section className="studio-card" aria-label={card.title}>
        <header><strong>{card.title}</strong><span className="studio-small">{card.group} · {card.price}</span></header>
        <p>{card.outcome}</p>
        {links('Adds automatically', card.requires)}
        {links('Needed by', card.neededBy)}
        {links('Often chosen with', card.recommends)}
        {card.bestFor.length > 0 && <p className="studio-small">Best for: {card.bestFor.join(', ')}</p>}
        <div className="studio-card-actions">
          {chosen ? <button type="button" className="studio-button is-secondary" onClick={() => onDrop([card.id])}>Remove from solution</button> : <button type="button" className="studio-button" onClick={() => onChoose([card.id])}>Add to solution</button>}
          <button type="button" className="studio-quiet" onClick={() => onShow(card.id)}>Show on the map</button>
        </div>
      </section>
    );
  }
  return <section className="studio-card" aria-label="Prices"><PriceView card={card} /></section>;
}

function ModuleRow({ line, chosen, onChoose, onDrop, onShow }: { line: StudioModuleLine; chosen: boolean; onChoose: (ids: readonly string[]) => void; onDrop: (ids: readonly string[]) => void; onShow: (id: string) => void }) {
  return (
    <li className="studio-module">
      <div>
        <button type="button" className="studio-module-name" onClick={() => onShow(line.id)}>{line.title}</button>
        <small>{line.group} · {line.price}</small>
        <small className="studio-reason">{line.reason}</small>
      </div>
      {chosen
        ? <button type="button" className="studio-chip is-on" onClick={() => onDrop([line.id])} aria-label={`Remove ${line.title}`}>✓ Chosen</button>
        : <button type="button" className="studio-chip" onClick={() => onChoose([line.id])} aria-label={`Add ${line.title}`}>Add</button>}
    </li>
  );
}

function PriceView({ card }: { card: ReturnType<typeof studioPriceCard> }) {
  return (
    <div className="studio-price">
      <ul>{card.lines.map(line => <li key={line.id}><span>{line.title}</span><b>{line.price}</b></li>)}</ul>
      {card.automatic.length > 0 && <>
        <p className="studio-subhead">Added automatically</p>
        <ul>{card.automatic.map(line => <li key={line.id}><span>{line.title}</span><b>{line.price}</b></li>)}</ul>
      </>}
      {card.totals.length > 0 && <p className="studio-totals">Separately, from {card.totals.map(total => total.label).join(' + ')}</p>}
      {card.afterConsultation.length > 0 && <p className="studio-small">Starting price included; the final price follows a consultation: {card.afterConsultation.join(', ')}.</p>}
      {card.personalQuote.length > 0 && <p className="studio-small">Not in the total, priced personally: {card.personalQuote.join(', ')}.</p>}
      {card.bundles.length > 0 && <>
        <p className="studio-subhead">Together, as one package</p>
        <ul>{card.bundles.map(bundle => <li key={bundle.key}><span>{bundle.name} <small>covers {bundle.coverCount}: {bundle.covers.map(titleOf).join(', ')}</small></span><b>{bundle.price}</b></li>)}</ul>
      </>}
      <p className="studio-note">{card.note}</p>
    </div>
  );
}

function Understood({ plan }: { plan: StudioPlan }) {
  const parts = [
    plan.understood.industry ? industryLabel(plan.understood.industry) : '',
    plan.understood.modules.length ? plan.understood.modules.map(titleOf).join(', ') : '',
    plan.understood.area ?? '',
  ].filter(Boolean);
  if (!parts.length) return null;
  return <p className="studio-understood">Understood: {parts.join(' · ')}{plan.source === 'planner+ai' ? ' (with your AI router)' : ''}</p>;
}

function FocusBar({ id, chosen, automatic, onChoose, onDrop, onAsk }: { id: string; chosen: boolean; automatic: boolean; onChoose: (ids: readonly string[]) => void; onDrop: (ids: readonly string[]) => void; onAsk: (text: string) => void }) {
  const solution = solutions.find(row => row.id === id);
  if (!solution) return null;
  return (
    <div className="studio-focus" aria-live="polite">
      <div>
        <strong>{solution.title}</strong>
        <p>{solution.outcome}</p>
        <small>{modulePrice(id)} · {chosen ? 'Chosen' : automatic ? 'Added automatically: another choice needs it' : 'Not chosen'}</small>
      </div>
      <div className="studio-focus-actions">
        {chosen ? <button type="button" className="studio-button is-secondary" onClick={() => onDrop([id])}>Remove</button> : <button type="button" className="studio-button" onClick={() => onChoose([id])}>Add</button>}
        <button type="button" className="studio-quiet" onClick={() => onAsk(`What does ${solution.title} connect to?`)}>Ask about it</button>
      </div>
    </div>
  );
}

function SolutionPanel({ selection, onDrop, onShow, onClear }: { selection: string[]; onDrop: (ids: readonly string[]) => void; onShow: (id: string) => void; onClear: () => void }) {
  const card = useMemo(() => studioPriceCard(selection), [selection]);
  if (!selection.length) {
    return <div className="studio-empty"><h2>Nothing chosen yet</h2><p>Tell the assistant about the business, or choose areas on the map. Everything chosen here also appears in the module workspace.</p></div>;
  }
  return (
    <section className="studio-solution" aria-label="Your solution">
      <header><h2>Your solution</h2><p>{card.lines.length} chosen · {card.automatic.length} added automatically. Buy each area on its own, or several together in a package.</p></header>
      <ul className="studio-solution-list">
        {card.lines.map(line => (
          <li key={line.id}>
            <button type="button" className="studio-module-name" onClick={() => onShow(line.id)}>{line.title}</button>
            <span>{line.price}</span>
            <button type="button" className="studio-remove" onClick={() => onDrop([line.id])} aria-label={`Remove ${line.title}`}>×</button>
          </li>
        ))}
      </ul>
      <PriceView card={{ ...card, lines: [] }} />
      <div className="studio-card-actions">
        <Link href="/app" className="studio-button">Review in the module workspace</Link>
        <Link href="/app?view=plan" className="studio-button is-secondary">Choose a package and request a quote</Link>
        <button type="button" className="studio-quiet" onClick={onClear}>Clear the selection</button>
      </div>
    </section>
  );
}

function WorkPanel({ work, onRefresh }: { work: Work; onRefresh: () => void }) {
  const approvals = work.approvals, leads = work.leads;
  return (
    <div className="studio-work">
      <section aria-label="Approvals">
        <header><h2>Approvals</h2><button type="button" className="studio-quiet" onClick={onRefresh}>Refresh</button></header>
        {approvals === null && <p className="studio-small">Loading…</p>}
        {approvals === 'unavailable' && <p className="studio-small">Approvals are shown to owners and admins.</p>}
        {approvals && approvals !== 'unavailable' && (approvals.open.length
          ? <ul className="studio-list">{approvals.open.slice(0, 8).map(item => <li key={item.approvalId}><span><b>{item.commandId}</b> <small>{item.business?.name ?? 'Whole workspace'} · risk {item.risk} · expires {when(item.expiresAt)}</small></span><span className="studio-tag is-neutral">{item.status}</span></li>)}</ul>
          : <p className="studio-small">No engine request is waiting for a decision.</p>)}
        <Link href="/admin?view=approvals" className="studio-quiet">Open the approval screen</Link>
      </section>
      <section aria-label="Lead searches">
        <header><h2>Lead searches</h2></header>
        {leads === null && <p className="studio-small">Loading…</p>}
        {leads === 'unavailable' && <p className="studio-small">Lead searches are shown to owners and admins.</p>}
        {leads && leads !== 'unavailable' && <>
          <p className="studio-small">{leads.budget.mapSearchesToday} of {leads.budget.mapSearchesPerDay} map searches and {leads.budget.siteChecksToday} of {leads.budget.siteChecksPerDay} website checks used today.</p>
          {leads.runs.length
            ? <ul className="studio-list">{leads.runs.slice(0, 6).map(run => <li key={run.id}><span><b>{run.source === 'owner-list' ? 'List' : 'Map search'}</b> <small>{run.status === 'succeeded' ? `${run.resultCount} found, ${run.newCount} new` : 'Failed: ' + run.detail} · {when(run.createdAt)}</small></span></li>)}</ul>
            : <p className="studio-small">No searches yet.</p>}
        </>}
      </section>
      <section aria-label="Other places">
        <header><h2>Elsewhere</h2></header>
        <ul className="studio-list">
          <li><Link href="/research">Research and the approval queue</Link></li>
          <li><Link href="/admin?view=ai">AI router and providers</Link></li>
          <li><Link href="/admin?view=settings">Settings</Link></li>
        </ul>
      </section>
    </div>
  );
}
