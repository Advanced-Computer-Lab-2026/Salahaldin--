import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Toast from '../../components/ui/Toast.jsx';
import FriendActionModal from '../../components/friends/FriendActionModal.jsx';
import { dateCell } from '../../components/requests/requestCells.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { friendsApi } from '../../services/friendsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { friendLine } from '../../utils/friends.js';
import './FriendsPage.css';

const TO_ID = 'friend-to';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// What the page already knows would be refused, in the server's own words (FriendsController.sendRequest).
function sendProblem(text, me, lists) {
  const to = text.trim();
  if (!to) return 'Enter the student ID or GUC email of the student to add.';
  if (same(to, me?.studentId) || same(to, me?.gucEmail)) return "You can't send a friend request to yourself.";
  const friend = lists.friends.find((r) => same(r.friend.studentId, to));
  if (friend) return `You are already friends with ${friend.friend.fullName}.`;
  const sent = lists.outgoing.find((r) => same(r.friend.studentId, to));
  if (sent) return `You already sent ${sent.friend.fullName} a friend request.`;
  return '';
}

function Who({ person, to }) {
  return (
    <span className="fr-who">
      {to ? (
        <Link className="nm" to={to}>
          {person.fullName}
        </Link>
      ) : (
        <b className="nm">{person.fullName}</b>
      )}
      <span className="sub">{friendLine(person)}</span>
    </span>
  );
}

function AddFriend({ me, lists, onSent }) {
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef(null);

  const fail = (message) => {
    setError(message);
    requestAnimationFrame(() => summaryRef.current?.focus());
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const problem = sendProblem(to, me, lists);
    if (problem) {
      fail(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await friendsApi.send(to.trim());
      setTo('');
      onSent(data);
    } catch (err) {
      fail(cleanMessage(err.message));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Window title="Add a friend" icon="plus" bodyClassName="win-b col fr-add">
      <form className="col fr-add-f" onSubmit={submit} noValidate>
        <ErrorSummary ref={summaryRef} fieldErrors={error ? [{ id: TO_ID, text: error }] : []} />
        <Field
          id={TO_ID}
          label="Student ID or GUC email"
          help="Only the exact student ID or GUC email finds a student."
          error={error}
          value={to}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setTo(event.target.value);
            if (error) setError('');
          }}
        />
        <div className="row fr-add-a">
          <button type="submit" className="btn pri" disabled={busy}>
            {busy ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </form>
    </Window>
  );
}

function RequestRows({ id, title, icon, rows, empty, dateLabel, actions }) {
  return (
    <Window id={id} title={`${title} · ${rows.length}`} icon={icon} bodyClassName="win-b fr-wb">
      {rows.length === 0 ? (
        <EmptyState mood="asleep" title={empty.title}>
          {empty.text}
        </EmptyState>
      ) : (
        <div className="tbl fr-tbl" role="table" aria-label={title}>
          <div className="th fr-row" role="row">
            <span role="columnheader">Student</span>
            <span role="columnheader">{dateLabel}</span>
            <span role="columnheader" className="num">
              Actions
            </span>
          </div>
          {rows.map((row) => (
            <div key={row.id} className="tr fr-row" role="row">
              <span role="cell">
                <Who person={row.friend} />
              </span>
              <span role="cell" className="fr-date">
                {dateCell(row.requestedAt)}
              </span>
              <span role="cell" className="fr-acts">
                {actions(row)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Window>
  );
}

export default function FriendsPage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const [view, setView] = useState({ status: 'loading', friends: [], incoming: [], outgoing: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [acting, setActing] = useState(null); // { kind, row }
  const [accepting, setAccepting] = useState('');
  const [actionError, setActionError] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    friendsApi
      .list({ signal: controller.signal })
      .then((data) =>
        setView({
          status: 'ready',
          friends: Array.isArray(data?.friends) ? data.friends : [],
          incoming: Array.isArray(data?.incoming) ? data.incoming : [],
          outgoing: Array.isArray(data?.outgoing) ? data.outgoing : [],
          error: ''
        })
      )
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView((current) => ({ ...current, status: current.status === 'refreshing' ? 'ready' : 'error', error: cleanMessage(err.message) }));
      });
    return () => controller.abort();
  }, [loadKey]);

  const reload = () => setLoadKey((k) => k + 1);
  const ready = view.status === 'ready' || view.status === 'refreshing';

  const onSent = (data) => {
    const name = data?.request?.friend?.fullName || 'the student';
    setActionError('');
    setToast(data?.accepted ? `You are now friends with ${name}.` : `Friend request sent to ${name}.`);
    reload();
  };

  const accept = async (row) => {
    setAccepting(String(row.id));
    setActionError('');
    try {
      await friendsApi.accept(row.id);
      setToast(`You are now friends with ${row.friend.fullName}.`);
    } catch (err) {
      setActionError(cleanMessage(err.message));
    } finally {
      setAccepting('');
      reload();
    }
  };

  const onActionDone = (row) => {
    const name = row.friend.fullName;
    const kind = acting.kind;
    setActing(null);
    setActionError('');
    setToast(kind === 'decline' ? `Request from ${name} declined.` : kind === 'cancel' ? `Request to ${name} cancelled.` : `${name} removed from your friends.`);
    reload();
  };

  const subtitle = ready
    ? [plural(view.friends.length, 'friend', 'friends'), plural(view.incoming.length, 'request received', 'requests received'), plural(view.outgoing.length, 'request sent', 'requests sent')].join(' · ')
    : 'Add a friend by their student ID or GUC email.';

  return (
    <Shell
      path={[roleKey === 'advisingStudent' ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'FRIENDS']}
      help="Add a friend by their exact student ID or GUC email. Open a friend to see their timetable and compare it with yours."
    >
      <PageHead title="Friends" subtitle={subtitle} />

      <div className="fr-grid">
        <div className="col fr-col">
          <AddFriend me={user} lists={view} onSent={onSent} />

          {view.status === 'loading' && (
            <Window title="Friend requests" icon="inbox">
              <div className="col fr-state" role="status">
                <p className="px fr-loading">
                  Loading
                  <span className="cur" />
                </p>
              </div>
            </Window>
          )}

          {view.status === 'error' && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col fr-alert-t">
                <b className="px">Could not load your friends</b>
                <span>{view.error}</span>
                <div>
                  <button type="button" className="btn sm" onClick={reload}>
                    Try again
                  </button>
                </div>
              </div>
            </div>
          )}

          {ready && actionError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col fr-alert-t">
                <b className="px">Could not accept it</b>
                <span>{actionError}</span>
                <span>The lists now show the latest state.</span>
              </div>
            </div>
          )}

          {ready && (
            <RequestRows
              id="requests-received"
              title="Requests received"
              icon="inbox"
              rows={view.incoming}
              dateLabel="Received"
              empty={{ title: 'No requests received', text: 'Friend requests other students send you show here.' }}
              actions={(row) => {
                const busy = accepting === String(row.id);
                return (
                  <>
                    <button type="button" className="btn sm" onClick={() => accept(row)} disabled={Boolean(accepting)}>
                      <i className="ic ic-check" aria-hidden="true" />
                      {busy ? 'Accepting…' : 'Accept'}
                    </button>
                    <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => setActing({ kind: 'decline', row })} disabled={Boolean(accepting)}>
                      Decline…
                    </button>
                  </>
                );
              }}
            />
          )}

          {ready && (
            <RequestRows
              id="requests-sent"
              title="Requests sent"
              icon="file"
              rows={view.outgoing}
              dateLabel="Sent"
              empty={{ title: 'No requests sent', text: 'Requests you send wait here until the student accepts or declines them.' }}
              actions={(row) => (
                <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => setActing({ kind: 'cancel', row })}>
                  Cancel request…
                </button>
              )}
            />
          )}
        </div>

        {ready && (
          <Window id="my-friends" title={`My friends · ${view.friends.length}`} icon="users" bodyClassName="win-b fr-wb" className="fr-friends">
            {view.friends.length === 0 ? (
              <EmptyState mood="asleep" title="No friends yet">
                Send a request with a student ID or GUC email. Once they accept, they show here.
              </EmptyState>
            ) : (
              <div className="tbl fr-tbl" role="table" aria-label="My friends" aria-busy={view.status === 'refreshing'}>
                <div className="th fr-row" role="row">
                  <span role="columnheader">Friend</span>
                  <span role="columnheader">Friends since</span>
                  <span role="columnheader" className="num">
                    Actions
                  </span>
                </div>
                {view.friends.map((row) => {
                  const to = `/friends/${encodeURIComponent(row.friend._id)}`;
                  return (
                    <div key={row.id} className="tr fr-row" role="row">
                      <span role="cell">
                        <Who person={row.friend} to={to} />
                      </span>
                      <span role="cell" className="fr-date">
                        {dateCell(row.acceptedAt)}
                      </span>
                      <span role="cell" className="fr-acts">
                        <Link className="btn sm" to={to}>
                          Timetable →
                        </Link>
                        <button type="button" className="btn sm out-dan" aria-haspopup="dialog" onClick={() => setActing({ kind: 'remove', row })}>
                          Remove friend…
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Window>
        )}
      </div>

      {acting && <FriendActionModal kind={acting.kind} row={acting.row} onClose={() => setActing(null)} onDone={onActionDone} onRefused={reload} />}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
