'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LeadView } from '@/lib/lead-finder';
import { leadTypeGroups, leadTypes } from '@/lib/lead-finder-types';
import { solutions } from '@/lib/solution-catalog';
import './lead-finder.css';

type Run = { id: string; source: string; typeId: string; query: Record<string, unknown>; status: string; detail: string; resultCount: number; newCount: number; truncated: boolean; createdAt: string };
type Overview = { runs: Run[]; counts: Record<string, number>; budget: { mapSearchesToday: number; mapSearchesPerDay: number; siteChecksToday: number; siteChecksPerDay: number }; attribution: { text: string; license: string; url: string } };
type LeadPage = { leads: LeadView[]; total: number; limit: number; offset: number };

const siteLabels: Record<string, string> = {
  'not-checked': 'Not checked', 'observed-working': 'Site works', 'observed-error': 'Site error', 'observed-unreachable': 'Unreachable',
  'robots-disallowed': 'Robots.txt: no', 'no-website': 'No website', skipped: 'Not fetched',
};
const statusLabels: Record<string, string> = { new: 'New', shortlisted: 'Shortlisted', rejected: 'Rejected', promoted: 'Sent to research' };
const solutionTitle = (id: string) => solutions.find(row => row.id === id)?.title || id;
const typeLabel = (id: string) => leadTypes.find(row => row.id === id)?.label || id.replace(/^custom:/, 'Tag ');

async function api<T>(body?: Record<string, unknown>, query = ''): Promise<T> {
  const response = await fetch('/api/lead-finder' + query, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const result = await response.json().catch(() => ({ error: `The server answered HTTP ${response.status}.` }));
  if (!response.ok) throw new Error((result as { error?: string }).error || `The server answered HTTP ${response.status}.`);
  return result as T;
}

/** A search the studio prepared. It only fills the form: the search runs when the user presses the button. */
export type LeadSearchPrefill = { typeId: string; area: string; country: string; nonce: number };

export function LeadFinder({ embedded = false, prefill }: { embedded?: boolean; prefill?: LeadSearchPrefill | null }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [page, setPage] = useState<LeadPage>({ leads: [], total: 0, limit: 100, offset: 0 });
  const [search, setSearch] = useState({ typeId: 'restaurant', customTag: '', areaKind: 'name', name: '', country: 'LT', south: '', west: '', north: '', east: '', limit: '200' });
  useEffect(() => {
    if (!prefill || !leadTypes.some(type => type.id === prefill.typeId)) return;
    queueMicrotask(() => setSearch(current => ({ ...current, typeId: prefill.typeId, areaKind: 'name', name: prefill.area || current.name, country: prefill.country || current.country })));
  }, [prefill]);
  const [list, setList] = useState({ csv: '', listName: '', typeId: '', country: 'LT' });
  const [filters, setFilters] = useState({ runId: '', status: '', website: 'any', search: '', offset: 0 });
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const query = useMemo(() => new URLSearchParams(Object.entries({ ...filters, offset: String(filters.offset) }).filter(([, value]) => value !== '' && value !== 'any')).toString(), [filters]);
  const loadOverview = useCallback(async () => setOverview(await api<Overview>()), []);
  const loadLeads = useCallback(async () => {
    const result = await api<LeadPage>(undefined, '?view=leads&' + query);
    setPage(result);
    setSelected(current => current.filter(id => result.leads.some(lead => lead.id === id)));
  }, [query]);
  useEffect(() => { queueMicrotask(() => { loadOverview().catch(problem => setError(problem.message)); }); }, [loadOverview]);
  useEffect(() => { queueMicrotask(() => { loadLeads().catch(problem => setError(problem.message)); }); }, [loadLeads]);

  const act = async (name: string, work: () => Promise<string>) => {
    setBusy(name); setError(''); setNotice('');
    try {
      setNotice(await work());
      await Promise.all([loadOverview(), loadLeads()]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The action failed.');
    } finally {
      setBusy('');
    }
  };

  const find = () => act('find', async () => {
    const area = search.areaKind === 'bbox'
      ? { kind: 'bbox', south: search.south, west: search.west, north: search.north, east: search.east }
      : { kind: 'name', name: search.name, country: search.country };
    const custom = search.typeId === 'custom';
    const result = await api<{ run: Run }>({ action: 'find', typeId: custom ? '' : search.typeId, customTag: custom ? search.customTag : '', area, limit: Number(search.limit) });
    setFilters(current => ({ ...current, runId: result.run.id, offset: 0 }));
    return result.run.status === 'succeeded' ? `${result.run.detail} ${result.run.newCount} are new to this workspace.` : `The search did not finish: ${result.run.detail}`;
  });

  const importList = () => act('import', async () => {
    const result = await api<{ run: Run; skipped: Array<{ row: number; reason: string }> }>({ action: 'import', ...list });
    setFilters(current => ({ ...current, runId: result.run.id, offset: 0 }));
    setList(current => ({ ...current, csv: '' }));
    return `${result.run.detail}${result.skipped.length ? ' Skipped rows: ' + result.skipped.slice(0, 5).map(row => `${row.row} (${row.reason})`).join(', ') + '.' : ''}`;
  });

  const decide = (decision: string) => act('decide', async () => {
    const result = await api<{ changed: number; unchanged: number }>({ action: 'decide', ids: selected, decision });
    return `${result.changed} updated${result.unchanged ? `; ${result.unchanged} already sent to research stay as they are` : ''}.`;
  });

  const check = () => act('check', async () => {
    const ids = selected.slice(0, 8);
    const result = await api<{ results: Array<{ state: string }> }>({ action: 'check', ids });
    const counts = result.results.reduce<Record<string, number>>((all, row) => ({ ...all, [row.state]: (all[row.state] || 0) + 1 }), {});
    return `Checked ${result.results.length} ${result.results.length === 1 ? 'website' : 'websites'}${selected.length > 8 ? ' (the first 8 selected)' : ''}: ` + Object.entries(counts).map(([state, count]) => `${count} ${siteLabels[state]?.toLowerCase() || state}`).join(', ') + '.';
  });

  const promote = () => act('promote', async () => {
    const result = await api<{ results: Array<{ status: string }> }>({ action: 'promote', ids: selected.slice(0, 100) });
    const queued = result.results.filter(row => row.status === 'queued' || row.status === 'linked-existing').length;
    return `${queued} sent to the research queue for confirmation${result.results.length > queued ? `; ${result.results.length - queued} were not sent (already sent, rejected or failed)` : ''}.`;
  });

  const readFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) { setError('The file is larger than 1 MB. Split it into smaller files.'); return; }
    file.text().then(csv => setList(current => ({ ...current, csv, listName: current.listName || file.name.replace(/\.[^.]+$/, '') })));
  };

  const allSelected = page.leads.length > 0 && page.leads.every(lead => selected.includes(lead.id));
  const toggle = (id: string) => setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  const run = overview?.runs.find(row => row.id === filters.runId);

  return (
    <div className={'lead-finder' + (embedded ? ' lead-finder-embedded' : '')}>
      {!embedded && (
        <header className="lead-finder-intro">
          <p className="lead-finder-eyebrow">FIND</p>
          <h1>Find businesses to work with</h1>
          <p>Search OpenStreetMap for any type of business in a town, or import your own list. Each business keeps its source. Check their websites, shortlist the ones that fit, then send them to research for confirmation.</p>
        </header>
      )}

      <section className="lead-finder-search" aria-label="Search the map">
        <h2>Search the map</h2>
        <div className="lead-finder-grid">
          <label>Business type
            <select value={search.typeId} onChange={event => setSearch({ ...search, typeId: event.target.value })}>
              {leadTypeGroups.map(group => (
                <optgroup key={group} label={group}>
                  {leadTypes.filter(type => type.group === group).map(type => <option key={type.id} value={type.id}>{type.label}</option>)}
                </optgroup>
              ))}
              <option value="custom">Another type (OpenStreetMap tag)…</option>
            </select>
          </label>
          {search.typeId === 'custom' && (
            <label>OpenStreetMap tag
              <input value={search.customTag} placeholder="craft=upholsterer" onChange={event => setSearch({ ...search, customTag: event.target.value })} />
            </label>
          )}
          <label>Area
            <select value={search.areaKind} onChange={event => setSearch({ ...search, areaKind: event.target.value })}>
              <option value="name">Town or district by name</option>
              <option value="bbox">Map box (coordinates)</option>
            </select>
          </label>
          {search.areaKind === 'name' ? (
            <>
              <label>Town or district<input value={search.name} placeholder="Vilnius" onChange={event => setSearch({ ...search, name: event.target.value })} /></label>
              <label>Country code<input value={search.country} maxLength={2} onChange={event => setSearch({ ...search, country: event.target.value.toUpperCase() })} /></label>
            </>
          ) : (
            (['south', 'west', 'north', 'east'] as const).map(side => (
              <label key={side}>{side[0].toUpperCase() + side.slice(1)}<input inputMode="decimal" value={search[side]} onChange={event => setSearch({ ...search, [side]: event.target.value })} /></label>
            ))
          )}
          <label>At most<input type="number" min={1} max={1000} value={search.limit} onChange={event => setSearch({ ...search, limit: event.target.value })} /></label>
        </div>
        <button type="button" disabled={Boolean(busy)} onClick={find}>{busy === 'find' ? 'Searching the map…' : 'Search the map'}</button>
        {overview && <p className="lead-finder-muted">{overview.budget.mapSearchesToday} of {overview.budget.mapSearchesPerDay} map searches used today.</p>}
      </section>

      <details className="lead-finder-import">
        <summary>Import your own list (CSV)</summary>
        <p className="lead-finder-muted">Columns are matched by name: name or pavadinimas, address or adresas, city or miestas, phone or telefonas, email or el. paštas, website or svetainė.</p>
        <div className="lead-finder-grid">
          <label>CSV file<input type="file" accept=".csv,text/csv" onChange={event => readFile(event.target.files?.[0])} /></label>
          <label>List name<input value={list.listName} onChange={event => setList({ ...list, listName: event.target.value })} /></label>
          <label>Business type
            <select value={list.typeId} onChange={event => setList({ ...list, typeId: event.target.value })}>
              <option value="">Not specified</option>
              {leadTypes.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}
            </select>
          </label>
          <label>Country code<input value={list.country} maxLength={2} onChange={event => setList({ ...list, country: event.target.value.toUpperCase() })} /></label>
        </div>
        <label>Or paste the list<textarea rows={4} value={list.csv} onChange={event => setList({ ...list, csv: event.target.value })} /></label>
        <button type="button" disabled={Boolean(busy) || !list.csv.trim()} onClick={importList}>{busy === 'import' ? 'Importing…' : 'Import list'}</button>
      </details>

      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}

      <section className="lead-finder-results" aria-label="Businesses found">
        <div className="lead-finder-toolbar">
          <h2>{page.total} {page.total === 1 ? 'business' : 'businesses'}{run ? ` from ${run.source === 'owner-list' ? 'the list' : 'the search'} of ${new Date(run.createdAt).toLocaleString()}` : ''}</h2>
          {filters.runId && <button type="button" className="lead-finder-secondary" onClick={() => setFilters({ ...filters, runId: '', offset: 0 })}>Show all searches</button>}
        </div>
        <div className="lead-finder-filters">
          <select aria-label="Status" value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value, offset: 0 })}>
            <option value="">Any status</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label} ({overview?.counts[value] ?? 0})</option>)}
          </select>
          <select aria-label="Website" value={filters.website} onChange={event => setFilters({ ...filters, website: event.target.value, offset: 0 })}>
            <option value="any">With or without website</option>
            <option value="without">No website listed</option>
            <option value="with">Website listed</option>
            <option value="checked">Website checked</option>
          </select>
          <input aria-label="Search name or address" placeholder="Search name or address" value={filters.search} onChange={event => setFilters({ ...filters, search: event.target.value, offset: 0 })} />
          <a className="lead-finder-export" href={'/api/lead-finder/export?' + query}>Export CSV</a>
        </div>
        <div className="lead-finder-actions" aria-label="Selected businesses">
          <span>{selected.length} selected</span>
          <button type="button" disabled={!selected.length || Boolean(busy)} onClick={() => decide('shortlisted')}>Shortlist</button>
          <button type="button" className="lead-finder-secondary" disabled={!selected.length || Boolean(busy)} onClick={() => decide('rejected')}>Reject</button>
          <button type="button" className="lead-finder-secondary" disabled={!selected.length || Boolean(busy)} onClick={() => decide('new')}>Back to new</button>
          <button type="button" className="lead-finder-secondary" disabled={!selected.length || Boolean(busy)} onClick={check}>{busy === 'check' ? 'Checking websites…' : 'Check websites'}</button>
          <button type="button" disabled={!selected.length || Boolean(busy)} onClick={promote}>{busy === 'promote' ? 'Sending…' : 'Send to research'}</button>
        </div>
        <div className="lead-finder-table" role="region" aria-label="Business list" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th><input type="checkbox" aria-label="Select all on this page" checked={allSelected} onChange={() => setSelected(allSelected ? [] : page.leads.map(lead => lead.id))} /></th>
                <th>Business</th><th>Contact</th><th>Website</th><th>Could use <small>(suggestion)</small></th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {page.leads.map(lead => (
                <tr key={lead.id} className={selected.includes(lead.id) ? 'selected' : ''}>
                  <td><input type="checkbox" aria-label={'Select ' + lead.name} checked={selected.includes(lead.id)} onChange={() => toggle(lead.id)} /></td>
                  <td>
                    <strong>{lead.name}</strong>
                    <small>{lead.category}</small>
                    <small>{[lead.address, lead.city].filter(Boolean).join(', ')}</small>
                    {lead.duplicateReason && <small className="lead-finder-warning">{lead.duplicateReason}</small>}
                    <small className="lead-finder-source">{lead.sourceUrl ? <a href={lead.sourceUrl} target="_blank" rel="noreferrer">{lead.attribution}</a> : lead.attribution}</small>
                  </td>
                  <td>
                    {lead.phone && <a href={'tel:' + lead.phone.replace(/[^+\d]/g, '')}>{lead.phone}</a>}
                    {lead.email && <small>{lead.email}</small>}
                    {lead.openingHours && <small title="Opening hours as mapped">{lead.openingHours}</small>}
                  </td>
                  <td>
                    {lead.website ? <a href={lead.website} target="_blank" rel="noreferrer nofollow">{lead.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a> : <span className="lead-finder-muted">None listed</span>}
                    {lead.links.slice(0, 3).map(link => <small key={link.url}><a href={link.url} target="_blank" rel="noreferrer nofollow">{link.kind.replace('-', ' ')}</a></small>)}
                    <span className={'lead-finder-badge site-' + lead.siteState} title={String(lead.site.detail || '')}>{siteLabels[lead.siteState] || lead.siteState}</span>
                  </td>
                  <td>
                    <ul className="lead-finder-fit">
                      {lead.fit.suggestions.slice(0, 4).map(row => <li key={row.solution} title={row.reason}>{solutionTitle(row.solution)}</li>)}
                    </ul>
                  </td>
                  <td><span className={'lead-finder-badge status-' + lead.status}>{statusLabels[lead.status]}</span></td>
                </tr>
              ))}
              {!page.leads.length && <tr><td colSpan={6} className="lead-finder-muted">No businesses yet. Search the map or import a list.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="lead-finder-pages">
          <button type="button" className="lead-finder-secondary" disabled={filters.offset === 0} onClick={() => setFilters({ ...filters, offset: Math.max(filters.offset - page.limit, 0) })}>Previous</button>
          <span>{page.total ? `${page.offset + 1}–${Math.min(page.offset + page.limit, page.total)} of ${page.total}` : ''}</span>
          <button type="button" className="lead-finder-secondary" disabled={page.offset + page.limit >= page.total} onClick={() => setFilters({ ...filters, offset: filters.offset + page.limit })}>Next</button>
        </div>
      </section>

      {!embedded && overview && overview.runs.length > 0 && (
        <section aria-label="Recent searches">
          <h2>Recent searches and lists</h2>
          <ul className="lead-finder-runs">
            {overview.runs.map(row => (
              <li key={row.id}>
                <button type="button" className="lead-finder-link" onClick={() => setFilters({ ...filters, runId: row.id, offset: 0 })}>
                  {row.source === 'owner-list' ? 'List' : typeLabel(row.typeId)}{row.query && typeof row.query === 'object' && 'area' in row.query ? ' · ' + String((row.query.area as { name?: string })?.name || 'map box') : ''}
                </button>
                <span>{row.status === 'succeeded' ? `${row.resultCount} found, ${row.newCount} new${row.truncated ? ', more exist' : ''}` : 'Failed: ' + row.detail}</span>
                <time>{new Date(row.createdAt).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="lead-finder-footer">
        <p>Map data <a href={overview?.attribution.url || 'https://www.openstreetmap.org/copyright'} target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, available under the Open Database License. Exports keep this attribution on every row.</p>
        <p>Website checks read robots.txt first and fetch only the home page. Suggestions are inferred from the type and what was seen, not confirmed by the business. Before sending marketing emails, check the consent rules that apply to you (in the EU, e-privacy rules usually require prior consent).</p>
      </footer>
    </div>
  );
}
