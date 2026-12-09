import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import JoinGroup from '../../components/friends/JoinGroup.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { friendsApi } from '../../services/friendsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { DAYS, PERIODS, slotSummary, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { firstName, friendLine } from '../../utils/friends.js';
import '../../components/requests/InboxTabs.css';
import './FriendPage.css';

const periodName = (p) => {
  const known = PERIODS.find((x) => x.startTime === p.startTime && x.endTime === p.endTime);
  return known ? `${known.label} (${p.startTime}–${p.endTime})` : `${p.startTime}–${p.endTime}`;
};

// Every session of a timetable for WeeklyCalendar.
function sessionsOf(timetable) {
  return (timetable?.courses || []).flatMap((c) =>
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
}

// GET /friends/:userId/schedule or /compare, whichever tab is open.
// A reload of the same view (after a join-group answer) keeps what is shown, so an open window stays open.
function useFriendData(userId, tab, termId, loadKey) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '', code: 0, key: '' });
  useEffect(() => {
    const controller = new AbortController();
    const key = `${userId}|${tab}|${termId}`;
    setState((current) =>
      current.key === key && current.data ? { ...current, status: 'refreshing', error: '' } : { status: 'loading', data: null, error: '', code: 0, key }
    );
    const call = tab === 'compare' ? friendsApi.compare : friendsApi.schedule;
    call(userId, { academicTermId: termId }, { signal: controller.signal })
      .then((data) => setState({ status: 'ready', data, error: '', code: 0, key }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState({ status: err.status === 404 ? 'missing' : 'error', data: null, error: cleanMessage(err.message), code: err.status, key });
      });
    return () => controller.abort();
  }, [userId, tab, termId, loadKey]);
  return state;
}

const TABS = [
  { key: 'timetable', label: 'Timetable', icon: 'cal' },
  { key: 'compare', label: 'Compare with mine', icon: 'users' }
];

function FriendTabs({ current, termId }) {
  const hrefOf = (key) => {
    const params = new URLSearchParams();
    if (key === 'compare') params.set('view', 'compare');
    if (termId) params.set('academicTermId', termId);
    const text = params.toString();
    return text ? `?${text}` : '?';
  };
  return (
    <nav className="tabs inbox-tabs" aria-label="Friend">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={hrefOf(tab.key)}
          className={`tab ${tab.key === current ? 'on' : ''}`.trim()}
          aria-current={tab.key === current ? 'page' : undefined}
        >
          <i className={`ic ic-${tab.icon}`} aria-hidden="true" />
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

const courseColumns = [
  { key: 'code', header: 'Code', width: '130px', render: (c) => c.course?.courseCode || '—' },
  { key: 'name', header: 'Course', width: 'minmax(0,2fr)', render: (c) => c.course?.courseName || '—' },
  { key: 'sessions', header: 'Sessions', width: 'minmax(0,1fr)', render: (c) => slotSummary(c.slots) },
  { key: 'hours', header: 'Credit hours', width: '150px', align: 'right', render: (c) => c.course?.creditHours ?? '—' }
];

const byCode = (list = []) => [...list].sort((a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode)));

const PHONE = '(max-width: 860px)';

// On a phone the grid uses the short day names (WeeklyCalendar compact), as the other schedule pages do.
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia?.(PHONE).matches || false);
  useEffect(() => {
    const list = window.matchMedia?.(PHONE);
    if (!list) return undefined;
    const onChange = () => setPhone(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return phone;
}

function TimetableTab({ data }) {
  const phone = usePhone();
  const schedule = data.schedule;
  const term = termLabel(data.academicTerm);
  if (!schedule) {
    return (
      <section className="win">
        <EmptyState mood="asleep" title="No timetable">
          {cleanMessage(data.reason, `${data.friend?.fullName || 'Your friend'} has no timetable to show for this term yet.`)}
        </EmptyState>
      </section>
    );
  }
  const sessions = sessionsOf(schedule);
  const courses = byCode(schedule.courses);
  return (
    <>
      <Window title={`Weekly schedule · ${term}`} icon="cal">
        {sessions.length ? (
          <WeeklyCalendar compact={phone} label={`${data.friend?.fullName}'s weekly schedule, ${term}`} sessions={sessions} />
        ) : (
          <EmptyState mood="asleep" title="No classes yet">
            No lecture, tutorial or lab is on this timetable yet.
          </EmptyState>
        )}
      </Window>
      <Window
        title={`Courses · ${courses.length}`}
        icon="book"
        bodyClassName="win-b fp-wb"
        footer={
          <span className="fp-total">
            <span>Total</span>
            <b>{hoursLabel(schedule.totalCreditHours)}</b>
          </span>
        }
      >
        <DataTable
          label={`${data.friend?.fullName}'s courses`}
          columns={courseColumns}
          rows={courses}
          getRowKey={(c) => String(c.course?._id || c.course?.courseCode)}
          emptyTitle="No courses"
          emptyMessage="This timetable has no courses this term."
        />
      </Window>
    </>
  );
}

function ComparePane({ title, timetable, reason, label }) {
  return (
    <div className="pane col fp-pane">
      <div className="fp-pane-h">
        <h2 className="px">{title}</h2>
        {timetable?.groupNumber != null && <span className="chip">Group {timetable.groupNumber}</span>}
      </div>
      {timetable ? (
        <WeeklyCalendar compact label={label} sessions={sessionsOf(timetable)} />
      ) : (
        <EmptyState mood="asleep" title="No timetable" className="fp-es">
          {reason}
        </EmptyState>
      )}
    </div>
  );
}

// The two timetables side by side get the same row heights: each day's row is as tall as the taller of the two, so
// the days line up and both grids are the same size. Measured again when the width changes.
function useSameRows(ref, deps) {
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const sync = () => {
      const grids = [...box.querySelectorAll('.wk.wkt')];
      grids.forEach((g) => (g.style.gridTemplateRows = ''));
      if (grids.length < 2) return;
      const rows = grids.map((g) => getComputedStyle(g).gridTemplateRows.split(' ').map(parseFloat));
      const count = Math.max(...rows.map((r) => r.length));
      const tallest = Array.from({ length: count }, (_, i) => Math.max(...rows.map((r) => r[i] || 0)));
      grids.forEach((g) => (g.style.gridTemplateRows = tallest.map((h) => `${Math.ceil(h)}px`).join(' ')));
    };
    sync();
    let width = box.clientWidth;
    const watch = new ResizeObserver(() => {
      if (box.clientWidth === width) return;
      width = box.clientWidth;
      sync();
    });
    watch.observe(box);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// Compare with mine: both timetables side by side, then the courses we both take and the time we are both free.
function CompareTab({ data }) {
  const friend = data.friend || {};
  const first = firstName(friend);
  const shared = data.shared || { courses: [], freePeriods: [], daysOffTogether: [] };
  const term = termLabel(data.academicTerm);
  const daysOff = shared.daysOffTogether || [];
  const freeByDay = new Map((shared.freePeriods || []).map((d) => [d.day, d.periods || []]));
  // Only the days with something free, so the card stays short.
  const freeDays = DAYS.map((day) => ({ day, periods: freeByDay.get(day) || [], off: daysOff.includes(day) })).filter((d) => d.off || d.periods.length);
  const both = data.mine && data.theirs;
  const panes = useRef(null);
  useSameRows(panes, [data]);

  return (
    <>
      <section ref={panes} className="win fp-cmp" aria-label={`Your timetable and ${first}'s, ${term}`}>
        <div className="split2 fp-split">
          <ComparePane title="You" timetable={data.mine} reason={data.reasons?.mine} label={`Your weekly schedule, ${term}`} />
          <div className="sash" aria-hidden="true" />
          <ComparePane title={first} timetable={data.theirs} reason={data.reasons?.theirs} label={`${friend.fullName}'s weekly schedule, ${term}`} />
        </div>
      </section>

      {both && (
        <div className="fp-grid">
          <Window title={`Shared courses · ${shared.courses.length}`} icon="book" bodyClassName="win-b fp-wb">
            <DataTable
              label="Shared courses"
              columns={[
                { key: 'code', header: 'Code', width: '120px', render: (c) => c.course?.courseCode || '—' },
                { key: 'name', header: 'Course', width: 'minmax(0,1fr)', render: (c) => c.course?.courseName || '—' }
              ]}
              rows={byCode(shared.courses)}
              getRowKey={(c) => String(c.course?._id || c.course?.courseCode)}
              emptyTitle="No shared courses"
              emptyMessage={`You and ${first} take no course in common this term.`}
            />
          </Window>

          <Window title="Free together" icon="clock" bodyClassName="win-b fp-wb">
            <DataTable
              label="Free time you both have"
              columns={[
                { key: 'day', header: 'Day', width: '130px', render: (d) => d.day },
                {
                  key: 'free',
                  header: 'Free',
                  width: 'minmax(0,1fr)',
                  render: (d) =>
                    d.off ? (
                      <span className="chip green">Day off together</span>
                    ) : (
                      <span className="fp-periods">
                        {d.periods.map((x) => (
                          <span key={x.startTime} className="fp-p">
                            {periodName(x)}
                          </span>
                        ))}
                      </span>
                    )
                }
              ]}
              rows={freeDays}
              getRowKey={(d) => d.day}
              emptyTitle="No free time together"
              emptyMessage={`You and ${first} have no free period at the same time this week.`}
            />
          </Window>
        </div>
      )}
    </>
  );
}

export default function FriendPage() {
  const { userId } = useParams();
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const [searchParams] = useSearchParams();
  const tab = searchParams.get('view') === 'compare' ? 'compare' : 'timetable';
  // The current term (the server's default); a link may still name another one with ?academicTermId.
  const termId = searchParams.get('academicTermId') || '';
  const [loadKey, setLoadKey] = useState(0);
  const state = useFriendData(userId, tab, termId, loadKey);
  const [toast, setToast] = useState('');
  const [sent, setSent] = useState(null);
  const closeToast = useCallback(() => setToast(''), []);
  const reload = () => setLoadKey((k) => k + 1);

  useEffect(() => {
    setSent(null);
  }, [userId, termId]);

  const data = state.status === 'ready' || state.status === 'refreshing' ? state.data : null;
  const [lastFriend, setLastFriend] = useState(null);
  useEffect(() => {
    if (data?.friend) setLastFriend(data.friend);
  }, [data]);
  const friend = data?.friend || (lastFriend && String(lastFriend._id) === String(userId) ? lastFriend : null);
  const group = tab === 'timetable' ? data?.schedule?.groupNumber : data?.theirs?.groupNumber;
  const subtitle = friend ? [friendLine(friend), group != null ? `Group ${group}` : null].filter(Boolean).join(' · ') : '';

  const onSent = (result) => {
    const groupNumber = result?.groupNumber ?? data?.joinGroup?.groupNumber;
    setSent({ groupNumber, requestId: result?.request?.id || result?.request?._id || null });
    setToast(`Swap request sent for group ${groupNumber}.`);
    reload();
  };

  const joinBox =
    roleKey === 'normalStudent' && data ? (
      <JoinGroup friend={data.friend} joinGroup={data.joinGroup} termId={termId} sent={sent} onSent={onSent} onRefused={reload} />
    ) : null;

  return (
    <Shell
      path={[roleKey === 'advisingStudent' ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'FRIENDS', friend?.fullName || 'FRIEND']}
      backTo="/friends"
      help="Compare with mine shows both timetables side by side, the courses you both take and when you are both free."
    >
      <PageHead
        title={friend?.fullName || 'Friend'}
        subtitle={subtitle || undefined}
        box={joinBox}
        tabs={state.status === 'missing' ? undefined : <FriendTabs current={tab} termId={termId} />}
      />

      {state.status === 'loading' && (
        <Window title={tab === 'compare' ? 'Compare with mine' : 'Timetable'} icon={tab === 'compare' ? 'users' : 'cal'}>
          <div className="col fp-state" role="status">
            <p className="px fp-loading">
              Loading
              <span className="cur" />
            </p>
          </div>
        </Window>
      )}

      {state.status === 'missing' && (
        <section className="win">
          <EmptyState
            mood="worried"
            title="Not found"
            role="alert"
            action={
              <Link className="btn" to="/friends">
                Friends →
              </Link>
            }
          >
            {state.error}
          </EmptyState>
        </section>
      )}

      {state.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col fp-alert-t">
            <b className="px">Could not load {tab === 'compare' ? 'the comparison' : 'the timetable'}</b>
            <span>{state.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={reload}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {data && tab === 'timetable' && <TimetableTab data={data} />}
      {data && tab === 'compare' && <CompareTab data={data} />}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
