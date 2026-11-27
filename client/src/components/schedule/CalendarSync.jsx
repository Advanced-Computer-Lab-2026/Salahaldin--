import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { calendarIntegrationApi, isGoogleConsentUrl } from '../../services/calendarIntegrationApi.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';

const RETURNS = {
  connected: { kind: 'ok', title: 'Google Calendar connected', text: 'You can now sync your schedule into it.' },
  denied: { kind: 'info', title: 'Not connected', text: 'You cancelled on Google, so nothing was connected.' },
  error: { kind: 'err', title: 'Could not connect Google Calendar', text: 'Google did not complete the connection. Try again.' }
};

const NOT_BUILT = [404, 501];

export function useCalendarSync(enabled, onSynced) {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState({ status: 'loading', connected: false, connectedAt: null, lastSyncedAt: null });
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState(null);
  const [returned, setReturned] = useState(null);
  const handledReturn = useRef(false);

  useEffect(() => {
    if (!enabled || handledReturn.current) return;
    const result = params.get('calendar');
    if (!result) return;
    handledReturn.current = true;
    setReturned(RETURNS[result] || RETURNS.error);
    if (result === 'connected') setState((s) => ({ ...s, connected: true }));
    const next = new URLSearchParams(params);
    next.delete('calendar');
    next.delete('reason');
    setParams(next, { replace: true });
  }, [enabled, params, setParams]);

  useEffect(() => {
    if (!enabled) return undefined;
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
  }, [enabled]);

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

  return { ...state, busy, problem, returned, connect, sync };
}

export function CalendarButton({ cal }) {
  const { status, connected, lastSyncedAt, busy, problem, connect, sync } = cal;

  if (status === 'off') {
    return (
      <div className="ws-cal">
        <button type="button" className="btn" disabled aria-describedby="ws-cal-why">
          Google Calendar
        </button>
        <span className="why" id="ws-cal-why">
          Not available yet
        </span>
      </div>
    );
  }

  const label =
    status === 'loading'
      ? 'Checking Google…'
      : busy === 'connect' && !connected
        ? 'Opening Google…'
        : busy === 'sync'
          ? 'Syncing…'
          : connected
            ? lastSyncedAt
              ? 'Sync again'
              : 'Sync to Google Calendar'
            : 'Add to Google Calendar →';
  const note =
    status === 'loading'
      ? ''
      : connected
        ? lastSyncedAt
          ? `Last synced ${formatDateTime(lastSyncedAt)} · syncing again replaces it`
          : 'Connected · not synced yet'
        : '';

  return (
    <div className="ws-cal">
      <div className="ws-cal-b">
        {connected && problem && (
          <button type="button" className="btn" onClick={connect} disabled={busy !== ''}>
            {busy === 'connect' ? 'Opening Google…' : 'Reconnect →'}
          </button>
        )}
        <button type="button" className="btn" onClick={connected ? sync : connect} disabled={busy !== '' || status === 'loading'}>
          <i className="ic ic-cal" aria-hidden="true" />
          {label}
        </button>
      </div>
      {note && <span className="ws-cal-n">{note}</span>}
    </div>
  );
}

export function CalendarAlerts({ cal }) {
  const { returned, problem } = cal;
  return (
    <>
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
            <span>{cleanMessage(problem.message)}</span>
          </div>
        </div>
      )}
    </>
  );
}
