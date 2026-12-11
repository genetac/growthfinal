'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

type Frame = { ready: boolean; detail?: string; image?: string; frameId?: string; kind?: string; controllable?: boolean; width?: number; height?: number; observedAt?: string };
export function MapsWorkspace({ enabled, searching, autoMinimize = false, canContinue, onContinue, onSourceChange }: { enabled: boolean; searching: boolean; autoMinimize?: boolean; canContinue: boolean; onContinue: () => void; onSourceChange: () => void }) {
  const [frame, setFrame] = useState<Frame | null>(null), [error, setError] = useState(''), [open, setOpen] = useState(true), [expanded, setExpanded] = useState(false), [sending, setSending] = useState(false), [text, setText] = useState('');
  const root = useRef<HTMLElement>(null), image = useRef<HTMLImageElement>(null), pulling = useRef(false), inputBusy = useRef(false), alive = useRef(true);
  const frameRef = useRef<Frame|null>(null);
  const refresh = useCallback(async () => {
    if (!enabled || pulling.current || document.hidden || root.current?.closest('[hidden]')) return;
    pulling.current = true;
    try {
      const response = await fetch('/api/discovery/browser', { cache: 'no-store', signal: AbortSignal.timeout(9000) });
      const value = await response.json() as Frame & { error?: string };
      if (!response.ok) throw Error(value.error || 'The Maps panel could not connect.');
      if (alive.current) { frameRef.current=value;setFrame(value); setError(''); }
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Maps view unavailable.'); }
    finally { pulling.current = false; }
  }, [enabled]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (!open || !enabled) return;
    const initial=setTimeout(()=>void refresh(),0);
    const timer = setInterval(() => void refresh(), 1500);
    return () => {clearTimeout(initial);clearInterval(timer);};
  }, [open, enabled, refresh]);
  useEffect(() => {const timer=setTimeout(()=>{if(searching)setOpen(true);},0);return()=>clearTimeout(timer);},[searching]);
  useEffect(() => {const timer=setTimeout(()=>{if(autoMinimize){setOpen(false);setExpanded(false);}},0);return()=>clearTimeout(timer);},[autoMinimize]);
  useEffect(() => { if (frame?.kind) onSourceChange(); }, [frame?.kind, onSourceChange]);
  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); };
  }, [expanded]);
  const send = useCallback(async (input: Record<string, unknown>) => {
    const current = frameRef.current;
    if (!current?.frameId || !current.controllable || inputBusy.current) return;
    inputBusy.current = true; setSending(true); setError('');
    try {
      const response = await fetch('/api/discovery/browser', { method: 'POST', headers: { 'content-type': 'application/json', 'x-growth-os-browser': 'workspace' }, body: JSON.stringify({ frameId: current.frameId, ...input }), signal: AbortSignal.timeout(9000) });
      const value = await response.json() as { error?: string };
      if (!response.ok) throw Error(value.error || 'Maps did not acknowledge this interaction.');
      if (alive.current) { void refresh(); onSourceChange(); }
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Maps interaction failed.'); }
    finally { inputBusy.current = false; if (alive.current) setSending(false); }
  }, [refresh, onSourceChange]);
  const point = useCallback((clientX: number, clientY: number) => {
    const box = image.current?.getBoundingClientRect(), current = frameRef.current;
    if (!box || !box.width || !box.height || !current?.width || !current.height) return null;
    return { x: Math.max(0, Math.min(current.width - 1, Math.floor((clientX - box.left) * current.width / box.width))), y: Math.max(0, Math.min(current.height - 1, Math.floor((clientY - box.top) * current.height / box.height))) };
  }, []);
  useEffect(() => {
    const element = image.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!frameRef.current?.controllable) return;
      event.preventDefault(); const coordinates = point(event.clientX, event.clientY);
      if (coordinates) void send({ action: 'scroll', ...coordinates, deltaY: Math.max(-1200, Math.min(1200, Math.round(event.deltaY))) });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [frame?.ready, open, send, point]);
  const consent = frame?.kind === 'consent', verification = frame?.kind === 'verification';
  const controls = Boolean(frame?.ready && frame.controllable && !sending && !error);
  return <section ref={root} className={'maps-workspace' + (expanded ? ' maps-expanded' : '')} data-testid="maps-workspace" aria-label="Live Google Maps research browser">
    <header><div><p className="research-eyebrow">Google Maps · live collector view</p><h2>{consent ? 'Choose your Google consent here' : verification ? 'Google needs a manual check' : 'Your Maps research window'}</h2></div><div className="maps-view-actions">{open && <button type="button" className="research-secondary" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Back to workspace' : 'Expand view'}</button>}<button type="button" className="research-secondary" aria-expanded={open} onClick={() => { setOpen(value => !value); setExpanded(false); }}>{open ? 'Minimize' : 'Show Maps'}</button></div></header>
    {open && <>
      {!enabled ? <div className="maps-placeholder"><strong>Use the local Growth OS launcher for Maps in this window.</strong><p>The live panel connects to your dedicated collector browser. Start the downloaded app with <code>npm.cmd run local:start</code>. No Scout or Google Places key is needed.</p></div> : <>
        <div className={'maps-guidance' + (consent || verification ? ' maps-needs-choice' : '')} aria-live="polite"><strong>{consent ? 'Google is waiting for your choice, not reporting zero listings.' : verification ? 'Complete Google’s check using this view or its collector window.' : searching ? 'Growth OS is reading this browser. Found businesses appear below.' : frame?.ready ? 'This is the same Maps session Growth OS reads.' : 'Start a business or area search above.'}</strong><p>{consent ? 'Click the consent option you prefer in the image. Scroll inside it if the choices are below the fold. Nothing is selected automatically.' : 'Click inside the image to interact. Use Tab / Enter for keyboard navigation, or send text to the field you selected. Esc returns keyboard focus to Growth OS.'}{searching && (consent || verification) ? ' The active search continues after consent; after a manual check, use Continue saved search if prompted.' : ''}</p></div>
        {error && <p role="alert">{error} <button type="button" className="research-secondary" onClick={() => void refresh()}>Reconnect view</button></p>}
        <div className={'maps-canvas' + (controls ? ' maps-interactive' : '')}>
          {frame?.ready && frame.image ? <img ref={image} src={frame.image} alt="Live Google Maps collector browser. Click a visible control or use Tab and Enter." width={frame.width} height={frame.height} tabIndex={0} draggable={false} aria-disabled={!controls} onClick={event => { if (!controls) return; event.currentTarget.focus(); const coordinates = point(event.clientX, event.clientY); if (coordinates) void send({ action: 'click', ...coordinates }); }} onKeyDown={event => {
            if (event.key === 'Escape') { event.currentTarget.blur(); return; }
            if (!controls) return;
            const key = event.key === 'Tab' ? (event.shiftKey ? 'Shift+Tab' : 'Tab') : (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' ? 'ControlOrMeta+A' : event.key === ' ' ? 'Space' : event.key;
            if (['Tab','Shift+Tab','Enter','Space','Backspace','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','ControlOrMeta+A'].includes(key)) { event.preventDefault(); void send({ action: 'key', key }); }
          }} /> : <div className="maps-placeholder"><span aria-hidden="true">◎</span><strong>{frame?.detail || 'Maps will appear here when you start a search.'}</strong><p>Consent, source progress, business results and confirmation stay in this workspace.</p></div>}
        </div>
        {frame?.ready && <div className="maps-controls"><div><button type="button" className="research-secondary" disabled={!controls} onClick={() => void send({ action: 'scroll', x: Math.floor((frame.width || 1280) / 2), y: Math.floor((frame.height || 900) / 2), deltaY: -650 })}>Scroll up</button><button type="button" className="research-secondary" disabled={!controls} onClick={() => void send({ action: 'scroll', x: Math.floor((frame.width || 1280) / 2), y: Math.floor((frame.height || 900) / 2), deltaY: 650 })}>Scroll down</button><button type="button" className="research-secondary" disabled={!controls} onClick={() => void send({ action: 'key', key: 'Tab' })}>Tab</button><button type="button" className="research-secondary" disabled={!controls} onClick={() => void send({ action: 'key', key: 'Enter' })}>Enter</button></div><form onSubmit={event => { event.preventDefault(); if (controls && text.trim()) void send({ action: 'text', text }); }}><input aria-label="Text for the selected Maps field" placeholder="Click a Maps field, then type here…" maxLength={500} value={text} disabled={!controls} onChange={event => setText(event.target.value)} /><button type="submit" disabled={!controls || !text.trim()}>Send text</button></form></div>}
        <footer><small>{sending ? 'Sending your interaction…' : !frame?.ready ? 'Waiting for a search.' : frame.controllable ? 'Interactive · dedicated Growth OS browser · live view updates about every 1.5 seconds' : 'Observation in progress · controls resume when collection finishes'}</small>{canContinue && <button type="button" disabled={searching || !frame?.ready || frame.kind !== 'maps' || !!error} onClick={onContinue}>Continue saved search · read this view</button>}</footer>
      </>}
    </>}
  </section>;
}
