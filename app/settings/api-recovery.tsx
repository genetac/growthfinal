'use client';
import {useCallback, useEffect, useState} from 'react';

type Recovery = {id: string; operationKey: string; method: string; path: string; state: string; detail: string};
type Delivery = {id: string; state: string; attempts: number; last_error: string};
type State = {recovery: Recovery[]; receiptDelivery: Delivery[]; recoveryTotal: number; receiptDeliveryTotal: number; error?: string};

export function ApiRecovery() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const response = await fetch('/api/public-api?view=recovery', {cache: 'no-store',signal:AbortSignal.timeout(20000)});
    const result = await response.json() as State;
    if (!response.ok) throw Error(result.error || 'Recovery status could not load.');
    setState(result);
  }, []);
  useEffect(() => {const timer=setTimeout(()=>{void load().catch(cause => setError(cause.message));},0);return()=>clearTimeout(timer);}, [load]);
  const retryReceipts = async () => {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/public-api', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({operation: 'retry-api-receipts'})});
      const result = await response.json() as {state?: State; error?: string};
      if (!response.ok || !result.state) throw Error(result.error || 'Saved receipts could not be delivered.');
      setState(result.state);
    } catch (cause) {setError(cause instanceof Error ? cause.message : 'Retry failed.');}
    finally {setBusy(false);}
  };
  return <section className="gw-settings-card gw-api-recovery">
    <header><div><h2>Integration recovery</h2><p>Saved API results and delivery history</p></div><button className="cui-secondary" disabled={busy} onClick={() => void load().catch(cause => setError(cause.message))}>Refresh</button></header>
    {error && <p role="alert">{error}</p>}
    {!state && !error && <p>Checking saved operations…</p>}
    {state && <><div className="gw-connection-row"><div><strong>{state.recoveryTotal ? `${state.recoveryTotal} ${state.recoveryTotal === 1 ? 'operation needs' : 'operations need'} a check` : 'No interrupted operations'}</strong><small>Successful operations keep their original result even when audit delivery is unavailable.</small></div><span className={'dw-badge ' + (state.recoveryTotal ? 'dw-missing' : 'dw-observed')}>{state.recoveryTotal ? 'Needs review' : 'Up to date'}</span></div>
      {state.recovery.length > 0 && <details className="gw-settings-detail"><summary>Review interrupted operations</summary><p>Check the business or provider record before taking another action. Keep the original operation key; a new key could duplicate work.</p>{state.recovery.map(row => <article key={row.id}><strong>{row.state === 'accepted' ? 'Waiting to start' : row.state === 'review-needed' ? 'Outcome needs review' : 'Processing'}</strong><p>{row.method} {row.path}</p><p>{row.detail}</p><small>Operation key: {row.operationKey}</small></article>)}</details>}
      {state.recoveryTotal>state.recovery.length&&<p>Showing the latest {state.recovery.length} interrupted operations.</p>}
      <div className="gw-connection-row"><div><strong>{state.receiptDeliveryTotal ? `${state.receiptDeliveryTotal} saved ${state.receiptDeliveryTotal === 1 ? 'receipt' : 'receipts'} awaiting delivery` : 'Receipt delivery is clear'}</strong><small>Retrying receipts updates history and webhook delivery. It does not repeat the business action.</small></div>{state.receiptDeliveryTotal > 0 && <button className="cui-secondary" disabled={busy} onClick={() => void retryReceipts()}>{busy ? 'Delivering…' : 'Retry saved receipts'}</button>}</div>
    </>}
  </section>;
}
