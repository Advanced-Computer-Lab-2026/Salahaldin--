import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import TicketStrip from '../../components/paper/TicketStrip.jsx';
import { useSwapForm } from '../../components/swap/SwapHead.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { dayMonth, daysLeft, groupDays, groupsText, readableDates, sessionsFromWeekly } from '../../utils/swap.js';
import './NewSwapRequestPage.css';

const SWAP_GROUPS = '/student/swap';

function headSub(data) {
  if (!data) return 'Pick the groups you would move to.';
  const date = data.deadline?.date;
  if (!date) return '';
  const left = daysLeft(date);
  return [`Deadline ${dayMonth(date)}`, left != null && left >= 0 ? `${left} ${left === 1 ? 'day' : 'days'} left` : null].filter(Boolean).join(' · ');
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
  const [showWeek, setShowWeek] = useState(false);
  const [seeing, setSeeing] = useState(null);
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
  const groupMeta = (group) => {
    const info = groupInfo.find((g) => g.groupNumber === group);
    if (!info) return null;
    const sessions = (info.courses || []).flatMap((c) =>
      (c.slots || []).map((slot) => ({
        key: String(slot.slotId ?? `${c.course?.courseCode}-${slot.type}-${slot.groupNumber}-${slot.day}-${slot.startTime}`),
        type: slot.type,
        groupNumber: slot.groupNumber,
        code: c.course?.courseCode,
        name: c.course?.courseName,
        room: slot.room,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime
      }))
    );
    return { off: groupDays(info).off, sessions };
  };

  return (
    <Shell
      path={['NORMAL_STUDENT', 'GROUP_SWAP', 'NEW_SWAP_REQUEST']}
      backTo={openedDirectly ? SWAP_GROUPS : undefined}
      onBack={leave}
      help="Pick every group you would be happy in: the first student from any of them who accepts gets your group. You can withdraw the request from My swap requests."
    >
      <PageHead title="New swap request" subtitle={headSub(data)} />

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
          <div className="col u-gap-8">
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
          <span className="u-f-1">
            {form.status === 'none'
              ? form.error
              : data.activeRequest
                ? 'You already have an open swap request.'
                : cleanMessage(readableDates(data.reason), 'Swap requests are not open.')}
          </span>
          {data?.activeRequest ? (
            <Link className="btn sm" to="/student/swap/requests">
              View it →
            </Link>
          ) : (
            <Link className="btn sm" to={SWAP_GROUPS}>
              Swap groups →
            </Link>
          )}
        </div>
      )}

      {canSubmit && (
        <>
          {error && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-8">
                <b className="px">Could not send the request</b>
                <span>{error.message}</span>
                {(error.retry || error.mine) && (
                  <div className="row u-gap-10">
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

          <section className="win nsr-form" aria-labelledby="nsr-want-h" {...unsaved.formProps}>
            <div className="win-b col nsr-pb">
              <TicketStrip
                left={{ label: 'You leave', value: myGroup != null ? `Group ${myGroup}` : '—' }}
                right={{ label: 'You move into', value: sortedPicks.length ? groupsText(sortedPicks) : 'Pick below', tone: sortedPicks.length ? '' : 'none' }}
              />

              <h2 className="nsr-ph3" id="nsr-want-h">
                Groups you would move to
              </h2>
              <div className="nsr-glist" role="group" aria-labelledby="nsr-want-h">
                {eligible.map((group) => {
                  const on = picks.includes(group);
                  const meta = groupMeta(group);
                  const seen = seeing === group;
                  return (
                    <div key={group} className="nsr-gitem">
                      <div className={`nsr-gopt ${on ? 'on' : ''}`.trim()}>
                        <button type="button" className="nsr-gpick" aria-pressed={on} onClick={() => toggle(group)}>
                          <span className="nsr-cbx" aria-hidden="true">
                            {on ? '✓' : ''}
                          </span>
                          <b>Group {group}</b>
                          {meta && (
                            <span className="nsr-off">
                              {meta.off.length > 0 ? (
                                <>
                                  <span className="mut">Off</span>
                                  {meta.off.map((day) => (
                                    <span key={day} className="chip plain nsr-day">
                                      {day}
                                    </span>
                                  ))}
                                </>
                              ) : (
                                <span className="mut">No day off</span>
                              )}
                            </span>
                          )}
                        </button>
                        {meta && (
                          <button
                            type="button"
                            className="tgl"
                            aria-expanded={seen}
                            aria-controls={seen ? `nsr-sched-${group}` : undefined}
                            aria-label={`${seen ? 'Hide' : 'See'} Group ${group}'s schedule`}
                            onClick={() => setSeeing(seen ? null : group)}
                          >
                            {seen ? 'Hide schedule' : 'See schedule'}
                            <span aria-hidden="true">{seen ? '▴' : '▾'}</span>
                          </button>
                        )}
                      </div>
                      {seen && meta && (
                        <div className="nsr-sched" id={`nsr-sched-${group}`}>
                          <WeeklyCalendar compact label={`Weekly schedule of Group ${group}`} sessions={meta.sessions} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="nsr-mine">
                <div className="nsr-mine-h">
                  <button type="button" className="tgl" aria-expanded={showWeek} aria-controls="nsr-week" onClick={() => setShowWeek((v) => !v)}>
                    {showWeek ? 'Hide your week' : 'Show your week'}
                    <span aria-hidden="true">{showWeek ? '▴' : '▾'}</span>
                  </button>
                  <span className="mut">what the other student gets</span>
                </div>
                {showWeek && (
                  <div id="nsr-week" className="nsr-week">
                    <WeeklyCalendar compact label="Your week now" sessions={sessions} />
                  </div>
                )}
              </div>

              <div className="row nsr-send">
                <span className="mut nsr-help">Nothing changes until someone accepts. You'll get an alert.</span>
                <button type="button" className="btn pri" onClick={send} disabled={sortedPicks.length === 0 || sending}>
                  {sending
                    ? 'Sending…'
                    : sortedPicks.length === 0
                      ? 'Pick a group'
                      : sortedPicks.length > 1
                        ? `Send request for ${sortedPicks.length} groups`
                        : 'Send request'}
                </button>
              </div>
            </div>
          </section>
        </>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
