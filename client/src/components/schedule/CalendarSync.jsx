import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import { calendarIntegrationApi, isGoogleConsentUrl } from '../../services/calendarIntegrationApi.js';
import { formatDateTime } from '../../utils/formatDate.js';

// req 116: connect the student's Google Calendar (OAuth) and sync the processed schedule into it, on "My schedule".
// The contract is in services/calendarIntegrationApi.js.

// What the server's redirect back from Google (?calendar=...) means.
const RETURNS = {
  connected: { kind: 'ok', title: 'Google Calendar connected', text: 'You can now sync your schedule into it.' },
  denied: { kind: 'info', title: 'Not connected', text: 'You cancelled on Google, so nothing was connected.' },
  // The text is fixed: anything taken from the address could be put there by whoever sent the link.
  error: { kind: 'err', title: 'Could not connect Google Calendar', text: 'Google did not complete the connection. Try again.' }
};

const NOT_BUILT = [404, 501];

export default function CalendarSync({ isFinal, onSynced }) {
  const [params, setParams] = useSearchParams();
  // 'loading' | 'ready' | 'unknown' (no status endpoint yet) | 'off' (the feature is not available on the server)
  const [state, setState] = useState({ status: 'loading', connected: false, connectedAt: null, lastSyncedAt: null });
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState(null); // { title, message } of the last failed Connect or Sync
  const [returned, setReturned] = useState(null);
  const handledReturn = useRef(false);

  // The answer Google's redirect left in the address (?calendar=connected|denied|error). It is read once, then
  // removed (with any ?reason=), so a reload does not show it again.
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
        // The server decides. ?calendar=connected only fills the gap until this answer: anyone can open a link with
        // it, so it never overrides { connected: false }, and its "connected" message goes too.
        const connected = Boolean(data?.connected);
        setState({ status: 'ready', connected, connectedAt: data?.connectedAt || null, lastSyncedAt: data?.lastSyncedAt || null });
        if (!connected) setReturned((r) => (r === RETURNS.connected ? RETURNS.error : r));
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // Without a status endpoint the page still offers Connect and Sync (see the contract), and ?calendar=connected
        // is the only hint there is; Sync still answers 409 when the account is not really connected.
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
      window.location.assign(data.url); // leaves the app for Google's consent page; the server sends the student back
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
  const syncBlocked = !isFinal ? 'Sync opens once your schedule is processed.' : status === 'ready' && !connected ? 'Connect Google Calendar first.' : '';

  return (
    <Window title="Google Calendar" icon="cal">
      <div className="col" style={{ gap: 14 }}>
        {returned && (
          <div className={`alert ${returned.kind === 'err' ? '' : returned.kind}`.trim()} role={returned.kind === 'err' ? 'alert' : 'status'}>
            <i className={`ic ic-${returned.kind === 'ok' ? 'check' : returned.kind === 'err' ? 'warn' : 'clock'} lg`} aria-hidden="true" />
            <div className="col" style={{ gap: 4 }}>
              <b className="px">{returned.title}</b>
              <span>{returned.text}</span>
            </div>
          </div>
        )}

        {problem && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 4 }}>
              <b className="px">{problem.title}</b>
              <span>{problem.message}</span>
            </div>
          </div>
        )}

        {status === 'off' ? (
          <div className="alert info" role="status">
            <i className="ic ic-clock lg" aria-hidden="true" />
            <div className="col" style={{ gap: 4 }}>
              <b className="px">Not available yet</b>
              <span>Calendar sync is not switched on yet. Your schedule on this page is still correct.</span>
            </div>
          </div>
        ) : (
          <>
            <span>
              Add every lecture, tutorial and lab to your Google Calendar as a weekly event for the whole teaching period, in
              Cairo time, with the course code and name, the type, the room and the instructor when known.
            </span>

            {status === 'loading' ? (
              <p className="px" role="status">
                Checking
                <span className="cur" />
              </p>
            ) : (
              (connected || state.lastSyncedAt) && (
                <dl className="dl">
                  <dt>Status</dt>
                  <dd>
                    <span className="chip green">Connected</span>
                    {state.connectedAt && <span className="mut"> since {formatDateTime(state.connectedAt)}</span>}
                  </dd>
                  <dt>Last synced</dt>
                  <dd>{state.lastSyncedAt ? formatDateTime(state.lastSyncedAt) : <span className="mut">Not synced yet</span>}</dd>
                </dl>
              )
            )}

            <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
              {/* Stays available once connected: if the student removed the access on Google, Sync says so and they
                  connect again from here. */}
              <button type="button" className={`btn ${connected ? '' : 'pri'}`.trim()} onClick={connect} disabled={busy !== '' || status === 'loading'}>
                <i className="ic ic-lock" aria-hidden="true" />
                {busy === 'connect' ? 'Opening Google…' : connected ? 'Connect again' : 'Connect Google Calendar'}
              </button>
              <button
                type="button"
                className={`btn ${connected ? 'pri' : ''}`.trim()}
                onClick={sync}
                disabled={busy !== '' || status === 'loading' || Boolean(syncBlocked)}
              >
                <i className="ic ic-up" aria-hidden="true" />
                {busy === 'sync' ? 'Syncing…' : state.lastSyncedAt ? 'Sync again' : 'Sync my schedule'}
              </button>
              {syncBlocked && <span className="help">{syncBlocked}</span>}
            </div>

            <span className="help">
              You sign in on Google’s own page. CAMPUS/OS never asks for or stores your Google password: it only keeps the
              access Google gives it. Syncing again replaces the events from the last sync.
            </span>
          </>
        )}
      </div>
    </Window>
  );
}
