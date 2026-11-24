import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import TicketStrip from '../../components/paper/TicketStrip.jsx';
import Stub from '../../components/paper/Stub.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import { useSwapForm } from '../../components/swap/SwapHead.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDate } from '../../utils/formatDate.js';
import { dayMonth, daysLeft, groupDays, groupsText, readableDates, sessionsFromWeekly, weekLine } from '../../utils/swap.js';
import './NewSwapRequestPage.css';

const SWAP_GROUPS = '/student/swap';

function headSub(data) {
  if (!data) return 'Pick the groups you would move to.';
  const label = data.academicTerm?.label;
  const date = data.deadline?.date;
  const left = daysLeft(date);
  const deadline = date
    ? `deadline ${formatDate(date)}${left != null && left >= 0 ? `, ${left} ${left === 1 ? 'day' : 'days'} left` : ''}`
    : null;
  return [label, deadline, 'one open request at a time'].filter(Boolean).join(' · ');
}

function sendError(err) {
  const message = cleanMessage(readableDates(err.message));
  if (err.status === 0 || err.status >= 500) {
    return {
      message: err.status === 0 ? 'The server did not respond. Check your connection and try again. Nothing was sent.' : `${message} Nothing was sent.`,
      retry: true,
      mine: false
    };
  }
  if (err.status === 400) return { message: `${message} The groups below are up to date.`, retry: false, mine: false };
  return { message, retry: false, mine: err.status === 409 && /active|open swap request/i.test(err.message) };
}

export default function NewSwapRequestPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [formKey, setFormKey] = useState(0);
  const form = useSwapForm(formKey);
  const [groupInfo, setGroupInfo] = useState([]);
  const [picks, setPicks] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const unsaved = useUnsavedChanges(picks, 'this swap request');

  useEffect(() => {
    if (!user?.id) return undefined;
    const controller = new AbortController();
    schedulesApi
      .swapGroups(user.id, undefined, { signal: controller.signal })
      .then((data) => setGroupInfo(Array.isArray(data?.groups) ? data.groups : []))
      .catch(() => setGroupInfo([]));
    return () => controller.abort();
  }, [user?.id, formKey]);

  const data = form.data;
  const eligible = useMemo(() => (Array.isArray(data?.eligibleGroups) ? [...data.eligibleGroups].sort((a, b) => a - b) : []), [data]);

  useEffect(() => {
    if (form.status !== 'ready') return;
    setPicks((current) => current.filter((g) => eligible.includes(g)));
  }, [form.status, eligible]);

  const sessions = sessionsFromWeekly(data?.currentSchedule?.weekly);
  const codes = (data?.currentSchedule?.courses || []).map((c) => c.course?.courseCode).filter(Boolean);
  const myGroup = data?.currentGroup;
  const canSubmit = form.status === 'ready' && data?.canSubmit === true;
  const sortedPicks = [...picks].sort((a, b) => a - b);

  const toggle = (group) => {
    setError(null);
    setPicks((current) => (current.includes(group) ? current.filter((g) => g !== group) : [...current, group]));
  };

  const send = async () => {
    if (sending || sortedPicks.length === 0) return;
    setSending(true);
    setError(null);
    try {
      const created = await swapRequestsApi.create({ desiredGroupNumbers: sortedPicks });
      const until = dayMonth(data?.deadline?.date);
      const who = sortedPicks.length > 1 ? `groups ${sortedPicks.join(', ')}` : `group ${sortedPicks[0]}`;
      navigate(`/student/swap/requests${created?.id ? `?request=${encodeURIComponent(created.id)}` : ''}`, {
        state: { toast: `Swap request sent. Students in ${who} can accept it${until ? ` until ${until}` : ''}.` }
      });
    } catch (err) {
      setError(sendError(err));
      if (err.status === 400) setFormKey((key) => key + 1);
    } finally {
      setSending(false);
    }
  };

  const leave = (goBack) => unsaved.guard(() => (openedDirectly ? navigate(SWAP_GROUPS) : goBack()));
  const groupLine = (group) => {
    const info = groupInfo.find((g) => g.groupNumber === group);
    if (!info) return '';
    const { used, off } = groupDays(info);
    return [used.join(', '), off.length ? `${off.join(', ')} off` : 'no day off'].filter(Boolean).join(' · ');
  };

  return (
    <Shell
      path={['NORMAL_STUDENT', 'GROUP_SWAP', 'NEW_SWAP_REQUEST']}
      backTo={openedDirectly ? SWAP_GROUPS : undefined}
      onBack={leave}
      tip="Pick every group you would be happy in: the first student from any of them who accepts gets your group. You can withdraw the request from My swap requests."
      keybar={[
        { label: 'TERM', value: data?.academicTerm?.label || '–' },
        { label: 'MY GROUP', value: myGroup != null ? `${myGroup}` : '–' },
        { label: 'PICKED', value: `${sortedPicks.length}` }
      ]}
    >
      <PageHead
        title="New swap request"
        subtitle={headSub(data)}
        box={canSubmit ? <NextBox>pick the groups you would move to.</NextBox> : null}
      />

      {form.status === 'loading' && (
        <section className="win">
          <div className="win-b">
            <p className="px" role="status">
              Loading
              <span className="cur" />
            </p>
          </div>
        </section>
      )}

      {form.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the swap form</b>
            <span>{form.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setFormKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {(form.status === 'none' || (form.status === 'ready' && !canSubmit)) && (
        <div className="why nsr-cant" role="note">
          <i className="ic ic-warn" aria-hidden="true" />
          <span style={{ flex: 1 }}>
            {form.status === 'none'
              ? form.error
              : data.activeRequest
                ? 'You already have an open swap request, and only one can be open at a time. New swap requests open again once it is withdrawn.'
                : cleanMessage(readableDates(data.reason), 'Swap requests are not open.')}
          </span>
          <Link className="btn sm" to={SWAP_GROUPS}>
            Swap groups →
          </Link>
        </div>
      )}

      {canSubmit && (
        <>
          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 8 }}>
                <b className="px">Could not send the request</b>
                <span>{error.message}</span>
                {(error.retry || error.mine) && (
                  <div className="row" style={{ gap: 10 }}>
                    {error.retry && (
                      <button type="button" className="btn sm" onClick={send} disabled={sending}>
                        Try again
                      </button>
                    )}
                    {error.mine && (
                      <Link className="btn sm" to="/student/swap/requests">
                        My swap requests →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <section className="win nsr-stub-win" aria-label="What you give">
            <Stub
              label="What you give"
              items={[
                { label: 'You give', children: <b>{myGroup != null ? `Group ${myGroup}` : '—'}</b> },
                {
                  label: 'Your courses',
                  className: 'grow',
                  children: (
                    <span className="crs">
                      {codes.map((code) => (
                        <i key={code}>{code}</i>
                      ))}
                    </span>
                  )
                },
                { label: 'Each week', children: <span className="tx">{weekLine(sessions)}</span> },
                {
                  label: '',
                  className: 'end',
                  children: (
                    <span>
                      <i className="ic ic-lock" aria-hidden="true" /> From your schedule
                    </span>
                  )
                }
              ]}
            />
          </section>

          <div className="nsr-split" {...unsaved.formProps}>
            <section className="nsr-week" aria-labelledby="nsr-week-h">
              <div className="shd">
                <h2 id="nsr-week-h">Your week now</h2>
                <span className="mut">This is what the other student gets</span>
              </div>
              <WeeklyCalendar label="Your week now" sessions={sessions} />
            </section>

            <section className="nsr-pane" aria-labelledby="nsr-want-h">
              <h2 className="nsr-ph3" id="nsr-want-h">
                Groups you want
              </h2>
              <div className="col nsr-pb">
                <TicketStrip
                  left={{ label: 'You leave', value: myGroup != null ? `Group ${myGroup}` : '—' }}
                  right={{ label: 'You move into', value: sortedPicks.length ? groupsText(sortedPicks) : 'Pick below', tone: sortedPicks.length ? '' : 'none' }}
                />
                <div className="nsr-glist" role="group" aria-label="Groups you want">
                  {eligible.map((group) => {
                    const on = picks.includes(group);
                    const line = groupLine(group);
                    return (
                      <button key={group} type="button" className={`nsr-gopt ${on ? 'on' : ''}`.trim()} aria-pressed={on} onClick={() => toggle(group)}>
                        <span className="nsr-cbx" aria-hidden="true">
                          {on ? '✓' : ''}
                        </span>
                        <span>
                          <b>Group {group}</b>
                          {line && <span className="sub">{line}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <span className="mut nsr-help">
                  Anyone in a group you pick, with exactly your courses, can accept
                  {data.deadline?.date ? ` until ${dayMonth(data.deadline.date)}` : ''}. Nothing changes until one of them does; you get an alert when it
                  happens.
                </span>
                <div className="row nsr-send">
                  {sortedPicks.length === 0 && (
                    <span className="why" id="nsr-why">
                      <i className="ic ic-warn" aria-hidden="true" />
                      Pick at least one group
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn pri"
                    onClick={send}
                    disabled={sortedPicks.length === 0 || sending}
                    aria-describedby={sortedPicks.length === 0 ? 'nsr-why' : undefined}
                  >
                    {sending ? 'Sending…' : sortedPicks.length > 1 ? `Send request for ${sortedPicks.length} groups` : 'Send request'}
                  </button>
                </div>
              </div>
            </section>
          </div>
        </>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
