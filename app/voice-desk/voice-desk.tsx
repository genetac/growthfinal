'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VoiceAccuracy, VoiceCaseView, VoiceProfileView, VoiceTranscriptionRoute } from '@/lib/voice-desk';
import {
  VOICE_CRITICAL_FIELDS, VOICE_DAYS, VOICE_FIELD_LABELS, VOICE_FIELDS, VOICE_VERTICAL_LABELS, VOICE_VERTICALS,
  type VoiceDay, type VoiceFieldKey, type VoiceVertical,
} from '@/lib/voice-desk-extract';
import './voice-desk.css';

type Overview = {
  mode: 'shadow';
  profiles: VoiceProfileView[];
  cases: VoiceCaseView[];
  accuracy: VoiceAccuracy;
  transcription: VoiceTranscriptionRoute;
  openCases: number;
  limits: { audioBytes: number; transcriptChars: number; profiles: number };
};
type Draft = Partial<Record<VoiceFieldKey, { verdict: 'correct' | 'wrong' | 'missed'; corrected: string }>>;
type ProfileDraft = { id: string; name: string; vertical: VoiceVertical; timezone: string; hours: Record<VoiceDay, string>; maxParty: string; vocabulary: string };

const RECORD_LIMIT_SECONDS = 180;
const DAY_LABELS: Record<VoiceDay, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const SOURCE_LABELS = { recording: 'Recorded', upload: 'Uploaded', typed: 'Typed' } as const;
const STATUS_LABELS = { new: 'Waiting for a call back', 'called-back': 'Called back', closed: 'Closed' } as const;
/** Example calls for trying the desk without a recording. They are written examples, not real callers. */
const EXAMPLES = [
  { label: 'Lithuanian reservation', text: 'Laba diena, čia Jonas Petraitis. Norėčiau rezervuoti staliuką keturiems žmonėms šeštadienį, pusę aštuonių vakaro. Mano telefonas 8 612 34567.' },
  { label: 'Lithuanian takeaway order', text: 'Sveiki, norėčiau užsakyti išsinešimui du humusus ir vieną šavarmą su vištiena, atsiimsiu septintą valandą. Skambinkit 861234567.' },
  { label: 'English booking', text: 'Hi, this is Anna. Can I book a table for two tomorrow at 7 pm? My number is +370 699 11223.' },
  { label: 'Cancellation', text: 'Labas, noriu atšaukti rytojaus rezervaciją, mano numeris aštuoni šeši vienas du trys keturi penki šeši septyni.' },
];
const EXAMPLE_PROFILE: Omit<ProfileDraft, 'id'> = {
  name: 'Example restaurant', vertical: 'restaurant', timezone: 'Europe/Vilnius',
  hours: { mon: 'closed', tue: '11:00-22:00', wed: '11:00-22:00', thu: '11:00-22:00', fri: '11:00-23:00', sat: '12:00-23:00', sun: '12:00-21:00' },
  maxParty: '8', vocabulary: 'Humusas\nFalafelis\nŠavarma su vištiena\nŠavarma su jautiena\nBaklava',
};

const emptyHours = () => Object.fromEntries(VOICE_DAYS.map(day => [day, ''])) as Record<VoiceDay, string>;
const draftFrom = (profile?: VoiceProfileView): ProfileDraft => profile
  ? {
    id: profile.id, name: profile.name, vertical: profile.vertical, timezone: profile.timezone,
    hours: Object.fromEntries(VOICE_DAYS.map(day => [day, profile.hours[day] === undefined ? '' : profile.hours[day]!.length ? profile.hours[day]!.join(', ') : 'closed'])) as Record<VoiceDay, string>,
    maxParty: profile.maxParty ? String(profile.maxParty) : '', vocabulary: profile.vocabulary.join('\n'),
  }
  : { id: '', name: '', vertical: 'restaurant', timezone: 'Europe/Vilnius', hours: emptyHours(), maxParty: '', vocabulary: '' };
const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const kilobytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The answer of a voice desk request, or its error message as an exception. */
async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { error?: unknown };
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The voice desk could not do that.');
  return data;
}
async function post<T = unknown>(body: Record<string, unknown>): Promise<T> {
  return readJson<T>(await fetch('/api/voice-desk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
}

export function VoiceDesk({ embedded = false }: { embedded?: boolean }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [profileId, setProfileId] = useState('');
  const [editing, setEditing] = useState<ProfileDraft | null>(null);
  const [mode, setMode] = useState<'record' | 'upload' | 'type'>('type');
  const [language, setLanguage] = useState<'' | 'lt' | 'en'>('lt');
  const [useAi, setUseAi] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState<string>('');
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  const load = useCallback(async () => {
    const data = await readJson<Overview>(await fetch('/api/voice-desk', { cache: 'no-store' }));
    setOverview(data);
    setProfileId(current => (current && data.profiles.some(profile => profile.id === current) ? current : data.profiles[0]?.id ?? ''));
    if (!data.profiles.length) setEditing(current => current ?? draftFrom());
  }, []);
  useEffect(() => { queueMicrotask(() => { load().catch(problem => setError(problem instanceof Error ? problem.message : 'The voice desk could not load.')); }); }, [load]);

  useEffect(() => {
    if (recordingSince === null) return;
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordingSince) / 1000);
      setSeconds(elapsed);
      if (elapsed >= RECORD_LIMIT_SECONDS && recorder.current?.state === 'recording') recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [recordingSince]);

  const profile = overview?.profiles.find(item => item.id === profileId);
  const run = useCallback(async (label: string, task: () => Promise<void>) => {
    setBusy(label); setError(''); setNotice('');
    try { await task(); } catch (problem) { setError(problem instanceof Error ? problem.message : 'The voice desk could not do that.'); } finally { setBusy(''); }
  }, []);
  // A review or a status change also moves the accuracy and the open count, so the overview is read again.
  const replaceCase = (next: VoiceCaseView) => {
    setOverview(current => current && { ...current, cases: current.cases.map(item => (item.id === next.id ? next : item)) });
    load().catch(problem => setError(problem instanceof Error ? problem.message : 'The voice desk could not load.'));
  };
  const added = useCallback(async (created: VoiceCaseView, message: string) => {
    await load();
    setOpen(created.id);
    setNotice(message);
  }, [load]);

  const sendAudio = useCallback((blob: Blob, source: 'recording' | 'upload') => run(source === 'recording' ? 'Transcribing the recording…' : 'Transcribing the file…', async () => {
    if (!profileId) throw new Error('Choose or save a business profile first.');
    if (overview && blob.size > overview.limits.audioBytes) throw new Error(`Keep a recording under ${Math.floor(overview.limits.audioBytes / 1024 / 1024)} MB.`);
    const form = new FormData();
    form.append('audio', blob, source === 'upload' && blob instanceof File ? blob.name : 'call');
    form.append('profileId', profileId);
    form.append('language', language);
    form.append('source', source);
    if (useAi) form.append('useAi', '1');
    const data = await readJson<{ case: VoiceCaseView; transcription: { provider: string; model: string; latencyMs: number } }>(await fetch('/api/voice-desk/audio', { method: 'POST', body: form }));
    await added(data.case, `Transcribed by ${data.transcription.provider} · ${data.transcription.model}. The recording was not stored.`);
  }), [added, language, overview, profileId, run, useAi]);

  const startRecording = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record here. Upload a file or type the call instead.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(candidate => MediaRecorder.isTypeSupported(candidate));
      const next = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32_000 } : undefined);
      chunks.current = [];
      next.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data); };
      next.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
        setRecordingSince(null);
        const blob = new Blob(chunks.current, { type: next.mimeType || 'audio/webm' });
        chunks.current = [];
        if (blob.size) void sendAudio(blob, 'recording');
      };
      next.start(1000);
      recorder.current = next;
      setSeconds(0);
      setRecordingSince(Date.now());
    } catch {
      setError('The microphone could not be opened. Allow it in the browser, or upload a file instead.');
    }
  };
  const stopRecording = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); };

  const sendTyped = (text: string) => run('Reading the call…', async () => {
    if (!profileId) throw new Error('Choose or save a business profile first.');
    const data = await post<{ case: VoiceCaseView }>({ action: 'typed', profileId, transcript: text, useAi });
    setTyped('');
    await added(data.case, 'The call was read and added for a call back.');
  });

  const saveProfile = (draft: ProfileDraft) => run('Saving the profile…', async () => {
    const hours = Object.fromEntries(VOICE_DAYS.filter(day => draft.hours[day].trim()).map(day => [day, draft.hours[day]]));
    const data = await post<{ profile: VoiceProfileView }>({ action: 'profile', profile: { id: draft.id || undefined, name: draft.name, vertical: draft.vertical, timezone: draft.timezone, hours, maxParty: draft.maxParty, vocabulary: draft.vocabulary } });
    setEditing(null);
    await load();
    setProfileId(data.profile.id);
    setNotice('The business profile is saved.');
  });

  const accuracy = overview?.accuracy;
  const transcription = overview?.transcription ?? null;

  return (
    <div className={embedded ? 'vd is-embedded' : 'vd'}>
      {!embedded && (
        <header className="vd-top">
          <Link className="vd-brand" href="/studio"><span aria-hidden="true">G</span><strong>Voice desk</strong></Link>
          <nav className="vd-links" aria-label="Voice desk links">
            <Link href="/studio">Studio</Link>
            <Link href="/admin?view=ai">AI Router</Link>
            <Link href="/admin">Admin</Link>
          </nav>
        </header>
      )}
      <div className="vd-body">
        <section className="vd-intro" aria-labelledby="vd-title">
          <div className="vd-title-row">
            <h1 id="vd-title">{embedded ? 'Calls' : 'Voice desk'}</h1>
            <span className="vd-badge">Shadow mode</span>
          </div>
          <p>Calls become cases for staff to call back. Nothing is said to the caller, sent or booked automatically. Mark what was read right or wrong: that measures the accuracy before any automatic step.</p>
          <p className="vd-stt">
            {transcription
              ? <>Speech to text: <strong>{transcription.providerLabel} · {transcription.model}</strong>. Recordings go once to that route and are not stored here.</>
              : <>No speech-to-text route is connected yet. Add one with the <em>transcription</em> task in <Link href="/admin?view=ai">AI Router</Link>, or type calls in the meantime.</>}
          </p>
        </section>

        {error && <p className="vd-alert is-error" role="alert">{error}</p>}
        {notice && !error && <p className="vd-alert" role="status">{notice}</p>}
        {busy && <p className="vd-alert is-busy" role="status">{busy}</p>}

        <div className="vd-grid">
          <section className="vd-card" aria-labelledby="vd-new-title">
            <h2 id="vd-new-title">New call</h2>
            <div className="vd-row">
              <label className="vd-field">
                <span>Business</span>
                <select value={profileId} onChange={event => setProfileId(event.target.value)} disabled={!overview?.profiles.length}>
                  {!overview?.profiles.length && <option value="">No profile yet</option>}
                  {overview?.profiles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <button type="button" className="vd-ghost" onClick={() => setEditing(draftFrom(profile))} disabled={!profile}>Edit</button>
              <button type="button" className="vd-ghost" onClick={() => setEditing(draftFrom())}>New profile</button>
            </div>
            {profile && <p className="vd-muted">{VOICE_VERTICAL_LABELS[profile.vertical]} · {profile.vocabulary.length} {profile.vertical === 'restaurant' ? 'menu items' : 'services'} · {profile.maxParty ? `up to ${profile.maxParty} people by phone` : 'no party limit saved'}</p>}

            <div className="vd-modes" role="tablist" aria-label="How the call comes in">
              {(['type', 'record', 'upload'] as const).map(item => (
                <button key={item} type="button" role="tab" aria-selected={mode === item} onClick={() => setMode(item)}>
                  {item === 'type' ? 'Type it' : item === 'record' ? 'Record' : 'Upload a file'}
                </button>
              ))}
            </div>

            {mode === 'type' && (
              <form onSubmit={event => { event.preventDefault(); if (typed.trim()) void sendTyped(typed); }}>
                <label className="vd-field">
                  <span>What the caller said</span>
                  <textarea rows={4} value={typed} maxLength={overview?.limits.transcriptChars ?? 6000} onChange={event => setTyped(event.target.value)} placeholder="Laba diena, norėčiau rezervuoti staliuką…" />
                </label>
                <div className="vd-examples" aria-label="Example calls">
                  {EXAMPLES.map(example => <button key={example.label} type="button" className="vd-chip" onClick={() => setTyped(example.text)}>{example.label}</button>)}
                </div>
                <button type="submit" className="vd-primary" disabled={!typed.trim() || !profileId || Boolean(busy)}>Read the call</button>
              </form>
            )}
            {mode === 'record' && (
              <div className="vd-recorder">
                {recordingSince === null
                  ? <button type="button" className="vd-primary" onClick={() => void startRecording()} disabled={!profileId || !transcription || Boolean(busy)}>● Start recording</button>
                  : <button type="button" className="vd-primary is-stop" onClick={stopRecording}>■ Stop · {seconds}s / {RECORD_LIMIT_SECONDS}s</button>}
                <p className="vd-muted">Speak as a caller would, up to three minutes. The recording is sent to your speech-to-text route when you stop.</p>
                {!transcription && <p className="vd-muted">Recording needs a speech-to-text route: connect one in <Link href="/admin?view=ai">AI Router</Link> with the transcription task. Typed calls work without one.</p>}
              </div>
            )}
            {mode === 'upload' && (
              <>
                <label className="vd-field">
                  <span>A voicemail or call recording (WebM, Ogg, WAV, MP3, M4A, FLAC or AAC)</span>
                  <input type="file" accept="audio/*,.webm,.ogg,.wav,.mp3,.m4a,.flac,.aac" disabled={!profileId || !transcription || Boolean(busy)}
                    onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void sendAudio(file, 'upload'); }} />
                </label>
                {!transcription && <p className="vd-muted">Uploading needs a speech-to-text route: connect one in <Link href="/admin?view=ai">AI Router</Link> with the transcription task. Typed calls work without one.</p>}
              </>
            )}

            <div className="vd-options">
              <label className="vd-field is-inline">
                <span>Language</span>
                <select value={language} onChange={event => setLanguage(event.target.value as '' | 'lt' | 'en')}>
                  <option value="lt">Lithuanian</option>
                  <option value="en">English</option>
                  <option value="">Automatic</option>
                </select>
              </label>
              <label className="vd-check">
                <input type="checkbox" checked={useAi} onChange={event => setUseAi(event.target.checked)} />
                <span>Also let my AI router read it (a second reading to compare; values need an exact quote)</span>
              </label>
            </div>
          </section>

          <section className="vd-card vd-gate" aria-labelledby="vd-gate-title">
            <h2 id="vd-gate-title">Accuracy</h2>
            {accuracy && (
              <>
                <p className="vd-big">{accuracy.accuracy === null ? '—' : `${Math.round(accuracy.accuracy * 1000) / 10}%`}</p>
                <p className="vd-muted">{accuracy.criticalCorrect} of {accuracy.criticalReviewed} key fields right, over {accuracy.reviewedCases} reviewed {accuracy.reviewedCases === 1 ? 'call' : 'calls'}.</p>
                <div className="vd-meter" role="img" aria-label={`${accuracy.reviewedCases} of ${accuracy.gate.minCases} reviewed calls`}>
                  <span style={{ width: `${Math.min(100, (accuracy.reviewedCases / accuracy.gate.minCases) * 100)}%` }} />
                </div>
                <p className="vd-gate-state">
                  {accuracy.gate.state === 'collecting' && `Review ${accuracy.gate.minCases - accuracy.reviewedCases} more calls before the ${Math.round(accuracy.gate.threshold * 100)}% gate can be judged.`}
                  {accuracy.gate.state === 'below' && `Below the ${Math.round(accuracy.gate.threshold * 100)}% gate. Shadow mode stays on.`}
                  {accuracy.gate.state === 'met' && 'The gate is met on these calls. Answering callers automatically still needs standing approvals (U-9), caller disclosure and a legal review.'}
                </p>
                {Object.keys(accuracy.byField).length > 0 && (
                  <table className="vd-mini">
                    <thead><tr><th scope="col">Field</th><th scope="col">Right</th><th scope="col">Wrong</th><th scope="col">Missed</th></tr></thead>
                    <tbody>
                      {VOICE_FIELDS.filter(key => accuracy.byField[key]).map(key => (
                        <tr key={key}><th scope="row">{VOICE_FIELD_LABELS[key]}</th><td>{accuracy.byField[key]!.correct}</td><td>{accuracy.byField[key]!.wrong}</td><td>{accuracy.byField[key]!.missed}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </section>
        </div>

        {editing && <ProfileForm key={editing.id || 'new'} draft={editing} busy={Boolean(busy)} onCancel={overview?.profiles.length ? () => setEditing(null) : undefined} onSave={saveProfile} />}

        <section className="vd-cases" aria-labelledby="vd-cases-title">
          <h2 id="vd-cases-title">Calls {overview ? <small>{overview.openCases} waiting for a call back</small> : null}</h2>
          {overview && !overview.cases.length && <p className="vd-muted">No calls yet. Type an example call above to see how it is read.</p>}
          {overview?.cases.map(item => (
            <CaseCard key={item.id} item={item} open={open === item.id} onToggle={() => setOpen(current => (current === item.id ? '' : item.id))}
              busy={Boolean(busy)} run={run} onChange={replaceCase} onDeleted={() => void load()} />
          ))}
        </section>
      </div>
    </div>
  );
}

function ProfileForm({ draft, busy, onCancel, onSave }: { draft: ProfileDraft; busy: boolean; onCancel?: () => void; onSave: (draft: ProfileDraft) => void }) {
  const [form, setForm] = useState(draft);
  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => setForm(current => ({ ...current, [key]: value }));
  return (
    <form className="vd-card vd-profile" onSubmit={event => { event.preventDefault(); onSave(form); }} aria-labelledby="vd-profile-title">
      <h2 id="vd-profile-title">{form.id ? 'Edit the business profile' : 'Describe the business the calls are for'}</h2>
      <p className="vd-muted">Opening hours check the times callers ask for; menu items or services are what the desk listens for. Write hours like 11:00-22:00, or “closed”. A blank day is not checked.</p>
      {!form.id && <button type="button" className="vd-chip" onClick={() => setForm(current => ({ ...current, ...EXAMPLE_PROFILE }))}>Fill in an example restaurant</button>}
      <div className="vd-form-grid">
        <label className="vd-field"><span>Name</span><input value={form.name} maxLength={120} onChange={event => set('name', event.target.value)} required /></label>
        <label className="vd-field"><span>Kind of business</span>
          <select value={form.vertical} onChange={event => set('vertical', event.target.value as VoiceVertical)}>
            {VOICE_VERTICALS.map(item => <option key={item} value={item}>{VOICE_VERTICAL_LABELS[item]}</option>)}
          </select>
        </label>
        <label className="vd-field"><span>Time zone</span><input value={form.timezone} onChange={event => set('timezone', event.target.value)} /></label>
        <label className="vd-field"><span>Largest party by phone (0 = no limit)</span><input inputMode="numeric" value={form.maxParty} onChange={event => set('maxParty', event.target.value)} /></label>
      </div>
      <fieldset className="vd-hours">
        <legend>Opening hours</legend>
        {VOICE_DAYS.map(day => (
          <label key={day} className="vd-field is-inline"><span>{DAY_LABELS[day]}</span>
            <input value={form.hours[day]} placeholder="11:00-22:00" onChange={event => setForm(current => ({ ...current, hours: { ...current.hours, [day]: event.target.value } }))} />
          </label>
        ))}
      </fieldset>
      <label className="vd-field"><span>{form.vertical === 'restaurant' ? 'Menu items' : 'Services'}, one per line</span>
        <textarea rows={5} value={form.vocabulary} onChange={event => set('vocabulary', event.target.value)} />
      </label>
      <div className="vd-row">
        <button type="submit" className="vd-primary" disabled={busy || !form.name.trim()}>Save profile</button>
        {onCancel && <button type="button" className="vd-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function Transcript({ item }: { item: VoiceCaseView }) {
  const parts = useMemo(() => {
    const spans = item.reading.fields.filter(field => field.evidence && field.end > field.start).sort((a, b) => a.start - b.start);
    const out: Array<{ text: string; field?: VoiceFieldKey }> = [];
    let at = 0;
    for (const span of spans) {
      if (span.start < at) continue;
      if (span.start > at) out.push({ text: item.transcript.slice(at, span.start) });
      out.push({ text: item.transcript.slice(span.start, span.end), field: span.key });
      at = span.end;
    }
    if (at < item.transcript.length) out.push({ text: item.transcript.slice(at) });
    return out;
  }, [item]);
  return <p className="vd-transcript">{parts.map((part, index) => (part.field ? <mark key={index} title={VOICE_FIELD_LABELS[part.field]} data-field={part.field}>{part.text}</mark> : <span key={index}>{part.text}</span>))}</p>;
}

function CaseCard({ item, open, onToggle, busy, run, onChange, onDeleted }: {
  item: VoiceCaseView; open: boolean; onToggle: () => void; busy: boolean;
  run: (label: string, task: () => Promise<void>) => Promise<void>; onChange: (next: VoiceCaseView) => void; onDeleted: () => void;
}) {
  const [draft, setDraft] = useState<Draft>({});
  const [missedField, setMissedField] = useState<VoiceFieldKey | ''>('');
  const [missedValue, setMissedValue] = useState('');
  const [note, setNote] = useState(item.statusNote);
  const read = new Set(item.reading.fields.map(field => field.key));
  const missable = VOICE_CRITICAL_FIELDS.filter(key => !read.has(key) && !draft[key] && !item.reviews[key]);
  const comparison = new Map((item.ai.comparison ?? []).map(entry => [entry.key, entry]));
  const mark = (key: VoiceFieldKey, verdict: 'correct' | 'wrong', corrected = '') => setDraft(current => ({ ...current, [key]: { verdict, corrected } }));
  const reviewed = Object.keys(item.reviews).length;

  const saveReview = () => run('Saving the review…', async () => {
    const reviews = Object.entries(draft).map(([field, entry]) => ({ field, verdict: entry!.verdict, corrected: entry!.corrected }));
    const data = await post<{ case: VoiceCaseView }>({ action: 'review', caseId: item.id, reviews });
    setDraft({});
    onChange(data.case);
  });
  const setStatus = (status: 'new' | 'called-back' | 'closed') => run('Saving…', async () => {
    const data = await post<{ case: VoiceCaseView }>({ action: 'status', caseId: item.id, status, note });
    onChange(data.case);
  });
  const erase = () => {
    if (!window.confirm('Delete this call? Its transcript, reading and reviews are erased and cannot be restored.')) return;
    void run('Deleting…', async () => { await post({ action: 'delete', caseId: item.id }); onDeleted(); });
  };

  return (
    <article className={`vd-case is-${item.status}`}>
      <button type="button" className="vd-case-head" aria-expanded={open} onClick={onToggle}>
        <span className="vd-case-when">{when(item.createdAt)} · {SOURCE_LABELS[item.source]}{item.profileName ? ` · ${item.profileName}` : ''}</span>
        <span className="vd-case-summary">{item.reading.summary || 'Nothing was read from this call'}</span>
        <span className={`vd-status is-${item.status}`}>{STATUS_LABELS[item.status]}{reviewed ? ` · ${reviewed} reviewed` : ''}</span>
      </button>
      {open && (
        <div className="vd-case-body">
          <Transcript item={item} />
          {item.reading.checks.length > 0 && (
            <ul className="vd-checks">{item.reading.checks.map((check, index) => <li key={index}>{check.message}</li>)}</ul>
          )}
          <table className="vd-fields">
            <thead>
              <tr><th scope="col">Field</th><th scope="col">Read as</th><th scope="col">From the words</th>{item.ai.state === 'used' && <th scope="col">AI read</th>}<th scope="col">Your check</th></tr>
            </thead>
            <tbody>
              {item.reading.fields.map(field => {
                const saved = item.reviews[field.key];
                const pending = draft[field.key];
                const compare = comparison.get(field.key);
                return (
                  <tr key={field.key}>
                    <th scope="row">{VOICE_FIELD_LABELS[field.key]}</th>
                    <td>{field.display}{field.note && <small>{field.note}</small>}</td>
                    <td className="vd-evidence">{field.evidence ? `“${field.evidence}”` : '—'}</td>
                    {item.ai.state === 'used' && <td className={compare?.agree ? 'is-agree' : 'is-differ'}>{compare?.ai ?? '—'}{compare && !compare.agree && <small>Differs</small>}</td>}
                    <td>
                      {saved && !pending && <span className={`vd-verdict is-${saved.verdict}`}>{saved.verdict === 'correct' ? 'Right' : `Wrong${saved.corrected ? `: ${saved.corrected}` : ''}`}</span>}
                      <span className="vd-review">
                        <button type="button" aria-pressed={pending?.verdict === 'correct'} onClick={() => mark(field.key, 'correct')}>Right</button>
                        <button type="button" aria-pressed={pending?.verdict === 'wrong'} onClick={() => mark(field.key, 'wrong', pending?.corrected ?? '')}>Wrong</button>
                      </span>
                      {pending?.verdict === 'wrong' && (
                        <input aria-label={`Right value for ${VOICE_FIELD_LABELS[field.key]}`} placeholder="What the caller said" value={pending.corrected} maxLength={200}
                          onChange={event => mark(field.key, 'wrong', event.target.value)} />
                      )}
                    </td>
                  </tr>
                );
              })}
              {Object.entries(item.reviews).filter(([key, review]) => review!.verdict === 'missed' && !read.has(key as VoiceFieldKey)).map(([key, review]) => (
                <tr key={key} className="is-missed">
                  <th scope="row">{VOICE_FIELD_LABELS[key as VoiceFieldKey]}</th><td>Not read</td><td>—</td>{item.ai.state === 'used' && <td>—</td>}
                  <td><span className="vd-verdict is-missed">Missed: {review!.corrected}</span></td>
                </tr>
              ))}
              {Object.entries(draft).filter(([, entry]) => entry!.verdict === 'missed').map(([key, entry]) => (
                <tr key={key} className="is-missed">
                  <th scope="row">{VOICE_FIELD_LABELS[key as VoiceFieldKey]}</th><td>Not read</td><td>—</td>{item.ai.state === 'used' && <td>—</td>}
                  <td><span className="vd-verdict is-missed">Missed: {entry!.corrected}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {missable.length > 0 && (
            <div className="vd-row vd-missed">
              <label className="vd-field is-inline"><span>The reading missed</span>
                <select value={missedField} onChange={event => setMissedField(event.target.value as VoiceFieldKey | '')}>
                  <option value="">Choose a field</option>
                  {missable.map(key => <option key={key} value={key}>{VOICE_FIELD_LABELS[key]}</option>)}
                </select>
              </label>
              <input aria-label="What the caller said" placeholder="What the caller said" value={missedValue} maxLength={200} onChange={event => setMissedValue(event.target.value)} />
              <button type="button" className="vd-ghost" disabled={!missedField || !missedValue.trim()}
                onClick={() => { if (missedField) { setDraft(current => ({ ...current, [missedField]: { verdict: 'missed', corrected: missedValue.trim() } })); setMissedField(''); setMissedValue(''); } }}>Add</button>
            </div>
          )}
          {item.ai.note && <p className="vd-muted">{item.ai.note}</p>}
          <p className="vd-muted">
            {item.audio ? `Recording: ${kilobytes(item.audio.bytes)} ${item.audio.type}, not stored (SHA-256 ${item.audio.sha256.slice(0, 12)}…). ` : 'Typed by staff. '}
            {item.stt ? `Transcribed by ${item.stt.provider} · ${item.stt.model}. ` : ''}
            Reading: {item.reading.extractor}, language {item.reading.language}.
          </p>
          <div className="vd-row vd-actions">
            <button type="button" className="vd-primary" disabled={busy || !Object.keys(draft).length} onClick={() => void saveReview()}>Save review</button>
            <input aria-label="Call back note" placeholder="Call back note (optional)" value={note} maxLength={500} onChange={event => setNote(event.target.value)} />
            {item.status !== 'called-back' && <button type="button" className="vd-ghost" disabled={busy} onClick={() => void setStatus('called-back')}>Called back</button>}
            {item.status !== 'closed' && <button type="button" className="vd-ghost" disabled={busy} onClick={() => void setStatus('closed')}>Close</button>}
            {item.status !== 'new' && <button type="button" className="vd-ghost" disabled={busy} onClick={() => void setStatus('new')}>Reopen</button>}
            <button type="button" className="vd-danger" disabled={busy} onClick={erase}>Delete</button>
          </div>
        </div>
      )}
    </article>
  );
}
