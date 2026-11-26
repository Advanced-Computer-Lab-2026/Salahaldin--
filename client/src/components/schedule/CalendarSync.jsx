import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { calendarIntegrationApi, isGoogleConsentUrl } from '../../services/calendarIntegrationApi.js';
import { formatDateTime } from '../../utils/formatDate.js';

const RETURNS = {
  connected: { kind: 'ok', title: 'Google Calendar connected', text: 'You can now sync your schedule into it.' },
  denied: { kind: 'info', title: 'Not connected', text: 'You cancelled on Google, so nothing was connected.' },
  error: { kind: 'err', title: 'Could not connect Google Calendar', text: 'Google did not complete the connection. Try again.' }
};

const NOT_BUILT = [404, 501];

// Shown on a student's own My schedule once the schedule is final (req 116). How it works is in the page's Floppy help.
export default function CalendarSync({ onSynced }) {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState({ status: 'loading', connected: false, connectedAt: null, lastSyncedAt: null });
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState(null);
  const [returned, setReturned] = useState(null);
  const handledReturn = useRef(false);

  useEffect(() => {
    if (handledReturn.current) return;
    const result = params.get('calendar');
    if (!result) return;
    handledReturn.current = true;
    setReturned(RETURNS[result] || RETURNS.error);
    if (result === 'connected') setState((s) => ({ ...s, connected: true }));
    const next = new URLSearchParams(params);
    next.delete('calendar');
    next.delete('reason');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    const controller = new AbortController();
    calendarIntegrationApi
      .status({ signal: controller.signal })
      .then((data) => {
        const connected = Boolean(data?.connected);
        setState({ status: 'ready', connected, connectedAt: data?.connectedAt || null, lastSyncedAt: data?.lastSyncedAt || null });
        if (!connected) setReturned((r) => (r === RETURNS.connected ? RETURNS.error : r));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState((s) => ({ ...s, status: 'unknown' }));
      });
    return () => controller.abort();
  }, []);

  const connect = async () => {
    setBusy('connect');
    setProblem(null);
    setReturned(null);
    try {
      const data = await calendarIntegrationApi.connectUrl();
      if (!isGoogleConsentUrl(data?.url)) throw new Error('The server did not give a Google sign-in address. Try again later.');
      window.location.assign(data.url);
    } catch (err) {
      if (NOT_BUILT.includes(err.status)) setState((s) => ({ ...s, status: 'off' }));
      else setProblem({ title: 'Could not open Google', message: err.message });
      setBusy('');
    }
  };

  const sync = async () => {
    setBusy('sync');
    setProblem(null);
    setReturned(null);
    try {
      const data = await calendarIntegrationApi.sync();
      const count = data?.eventsCreated;
      setState((s) => ({ ...s, connected: true, lastSyncedAt: data?.syncedAt || new Date().toISOString() }));
      onSynced(
        typeof count === 'number'
          ? `Your schedule was synced: ${count} weekly ${count === 1 ? 'class' : 'classes'} in your Google Calendar.`
          : 'Your schedule was synced to your Google Calendar.'
      );
    } catch (err) {
      if (NOT_BUILT.includes(err.status)) setState((s) => ({ ...s, status: 'off' }));
      else setProblem({ title: 'Not synced', message: err.message });
    } finally {
      setBusy('');
    }
  };

  const { status, connected } = state;
  const line =
    status === 'loading'
      ? 'Checking…'
      : connected
        ? `Connected${state.lastSyncedAt ? ` · last synced ${formatDateTime(state.lastSyncedAt)}` : ' · not synced yet'}`
        : 'Add your classes as weekly events';

  return (
    <section className="win" aria-labelledby="cs-h">
      <div className="win-b col u-gap-12">
        {returned && (
          <div className={`alert ${returned.kind === 'err' ? '' : returned.kind}`.trim()} role={returned.kind === 'err' ? 'alert' : 'status'}>
            <i className={`ic ic-${returned.kind === 'ok' ? 'check' : returned.kind === 'err' ? 'warn' : 'clock'} lg`} aria-hidden="true" />
            <div className="col u-gap-4">
              <b className="px">{returned.title}</b>
              <span>{returned.text}</span>
            </div>
          </div>
        )}

        {problem && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-4">
              <b className="px">{problem.title}</b>
              <span>{problem.message}</span>
            </div>
          </div>
        )}

        <div className="row wrap u-gap-12 u-ai-center">
          <i className="ic ic-cal" aria-hidden="true" />
          <b className="px" id="cs-h">
            Google Calendar
          </b>
          <span className="mut u-f-1">{status === 'off' ? 'Not available yet' : line}</span>
          {status !== 'off' && status !== 'loading' && (
            <>
              {connected && problem && (
                <button type="button" className="btn sm" onClick={connect} disabled={busy !== ''}>
                  {busy === 'connect' ? 'Opening Google…' : 'Reconnect'}
                </button>
              )}
              <button type="button" className="btn sm pri" onClick={connected ? sync : connect} disabled={busy !== ''}>
                {busy === 'connect' && !connected
                  ? 'Opening Google…'
                  : busy === 'sync'
                    ? 'Syncing…'
                    : connected
                      ? state.lastSyncedAt
                        ? 'Sync again'
                        : 'Sync'
                      : 'Connect'}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
