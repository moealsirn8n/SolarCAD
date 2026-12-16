import { useEffect, useState } from 'react';

type ApiState = 'checking' | 'online' | 'offline';
const endpoint = '/api/v1/health/live';

export function StatusPanel() {
  const [state, setState] = useState<ApiState>('checking');
  const [checkedAt, setCheckedAt] = useState<Date>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    async function check() {
      let next: ApiState = 'offline';
      try {
        const res = await fetch(endpoint, { signal: controller.signal, cache: 'no-store' });
        if (res.ok) {
          const { data } = await res.json();
          if (data?.status === 'ok' && data.service === 'solarcad-api') next = 'online';
        }
      } catch {
        // A timeout or missing backend reports the same unavailable service.
      } finally {
        clearTimeout(timeout);
        if (active) {
          setState(next);
          setCheckedAt(new Date());
        }
      }
    }
    void check();
    const refresh = window.setTimeout(() => setAttempt(n => n + 1), 10000);
    return () => { active = false; controller.abort(); clearTimeout(timeout); clearTimeout(refresh); };
  }, [attempt]);

  const label = { checking: 'Checking', online: 'Connected', offline: 'Unavailable' }[state];
  return <section className="card status">
    <div className="card-title"><h2>API connection</h2><span className="service-glyph" aria-hidden="true">⌁</span></div>
    <div className={'signal ' + state} role="status"><i />{label}</div>
    <a className="endpoint" href={endpoint} target="_blank" rel="noreferrer">/api/v1/health/live ↗</a>
    {state === 'offline' && <p className="error">The SolarCAD API could not be reached. Check that the API service is running.</p>}
    <div className="check-row"><small>{checkedAt ? 'Checked ' + checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Connecting…'}</small>
      <button className="text-button" onClick={() => { setState('checking'); setAttempt(n => n + 1); }} disabled={state === 'checking'}>Check again</button>
    </div>
  </section>;
}
