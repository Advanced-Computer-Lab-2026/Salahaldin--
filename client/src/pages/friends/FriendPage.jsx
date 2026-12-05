import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Toast from '../../components/ui/Toast.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import JoinGroup from '../../components/friends/JoinGroup.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { friendsApi } from '../../services/friendsApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { DAYS, PERIODS, slotSummary, sortTerms, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { firstName, friendLine } from '../../utils/friends.js';
import '../../components/requests/InboxTabs.css';
import './FriendPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const periodName = (p) => {
  const known = PERIODS.find((x) => x.startTime === p.startTime && x.endTime === p.endTime);
  return known ? `${known.label} (${p.startTime}–${p.endTime})` : `${p.startTime}–${p.endTime}`;
};

// Every session of a timetable for WeeklyCalendar; `shared` marks the very same class (slotId) the other one has.
function sessionsOf(timetable, sharedIds = null) {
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
      endTime: slot.endTime,
      shared: Boolean(sharedIds && sharedIds.has(String(slot.slotId)))
    }))
  );
}

function useTerms() {
  const [terms, setTerms] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    academicTermsApi
      .list({ signal: controller.signal })
      .then((list) => setTerms(sortTerms(Array.isArray(list) ? list : [])))
      .catch(() => setTerms([]));
    return () => controller.abort();
  }, []);
  return terms;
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

function ComparePane({ title, timetable, reason, sharedIds, label }) {
  return (
    <div className="pane col fp-pane">
      <div className="fp-pane-h">
        <h2 className="px">{title}</h2>
        {timetable?.groupNumber != null && <span className="chip">Group {timetable.groupNumber}</span>}
      </div>
      {timetable ? (
        <WeeklyCalendar compact label={label} sessions={sessionsOf(timetable, sharedIds)} />
      ) : (
        <EmptyState mood="asleep" title="No timetable" className="fp-es">
          {reason}
        </EmptyState>
      )}
    </div>
  );
}

function CompareTab({ data }) {
  const friend = data.friend || {};
  const first = firstName(friend);
  const shared = data.shared || { classes: [], courses: [], freePeriods: [], daysOffTogether: [] };
  const counts = data.counts || {};
  const sharedIds = new Set((shared.classes || []).map((c) => String(c.slotId)));
  const term = termLabel(data.academicTerm);
  const daysOff = shared.daysOffTogether || [];
  const freeByDay = new Map((shared.freePeriods || []).map((d) => [d.day, d.periods || []]));
  const both = data.mine && data.theirs;

  return (
    <>
      <section className="win fp-cmp" aria-labelledby="fp-cmp-h">
        <div className="rescap fp-cap">
          <b id="fp-cmp-h">You and {first} · {term}</b>
          {both && (
            <span className="fp-counts">
              {plural(counts.sharedClasses ?? shared.classes.length, 'shared class', 'shared classes')} · {plural(counts.sharedCourses ?? shared.courses.length, 'shared course', 'shared courses')} ·{' '}
              {plural(counts.freePeriods ?? 0, 'free period', 'free periods')} together · {plural(daysOff.length, 'day off', 'days off')} together
            </span>
          )}
        </div>
        {both && sharedIds.size > 0 && (
          <p className="fp-key">
            <span className="wk-sh">Shared</span> marks a class you both attend: the same course, group, day, time and room.
          </p>
        )}
        <div className="split2 fp-split">
          <ComparePane title="You" timetable={data.mine} reason={data.reasons?.mine} sharedIds={sharedIds} label={`Your weekly schedule, ${term}`} />
          <div className="sash" aria-hidden="true" />
          <ComparePane title={first} timetable={data.theirs} reason={data.reasons?.theirs} sharedIds={sharedIds} label={`${friend.fullName}'s weekly schedule, ${term}`} />
        </div>
      </section>

      {both && (
        <div className="fp-grid">
          <Window title={`Shared courses · ${shared.courses.length}`} icon="book" bodyClassName="win-b fp-wb">
            <DataTable
              label="Shared courses"
              columns={[
                { key: 'code', header: 'Code', width: '120px', render: (c) => c.course?.courseCode || '—' },
                { key: 'name', header: 'Course', width: 'minmax(0,2fr)', render: (c) => c.course?.courseName || '—' },
                {
                  key: 'groups',
                  header: 'Groups',
                  width: 'max-content',
                  render: (c) => (c.sameGroups ? <span className="chip green">Same groups</span> : <span className="chip">Different groups</span>)
                },
                { key: 'n', header: 'Shared classes', width: '150px', align: 'right', render: (c) => c.sharedSessions ?? 0 }
              ]}
              rows={byCode(shared.courses)}
              getRowKey={(c) => String(c.course?._id || c.course?.courseCode)}
              emptyTitle="No shared courses"
              emptyMessage={`You and ${first} take no course in common this term.`}
            />
          </Window>

          <Window title="Free together" icon="clock" bodyClassName="win-b fp-wb">
            <DataTable
              label="Free periods you both have"
              columns={[
                { key: 'day', header: 'Day', width: '130px', render: (d) => d.day },
                {
                  key: 'free',
                  header: 'Free periods you both have',
                  width: 'minmax(0,1fr)',
                  render: (d) =>
                    daysOff.includes(d.day) ? (
                      <span className="chip green">Day off together</span>
                    ) : d.periods.length ? (
                      <span className="fp-periods">
                        {d.periods.map((x) => (
                          <span key={x.startTime} className="fp-p">
                            {periodName(x)}
                          </span>
                        ))}
                      </span>
                    ) : (
                      'None'
                    )
                }
              ]}
              rows={DAYS.map((day) => ({ day, periods: freeByDay.get(day) || [] }))}
              getRowKey={(d) => d.day}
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
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('view') === 'compare' ? 'compare' : 'timetable';
  const termId = searchParams.get('academicTermId') || '';
  const [loadKey, setLoadKey] = useState(0);
  const state = useFriendData(userId, tab, termId, loadKey);
  const terms = useTerms();
  const [toast, setToast] = useState('');
  const [sent, setSent] = useState(null);
  const closeToast = useCallback(() => setToast(''), []);
  const reload = () => setLoadKey((k) => k + 1);

  useEffect(() => {
    setSent(null);
  }, [userId, termId]);

  const setParam = (key, value) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: false }
    );

  const data = state.status === 'ready' || state.status === 'refreshing' ? state.data : null;
  const [lastFriend, setLastFriend] = useState(null);
  useEffect(() => {
    if (data?.friend) setLastFriend(data.friend);
  }, [data]);
  const friend = data?.friend || (lastFriend && String(lastFriend._id) === String(userId) ? lastFriend : null);
  const shownTermId = termId || (data?.academicTerm?._id ? String(data.academicTerm._id) : '');
  const group = tab === 'timetable' ? data?.schedule?.groupNumber : data?.theirs?.groupNumber;
  const subtitle = friend ? [friendLine(friend), group != null ? `Group ${group}` : null].filter(Boolean).join(' · ') : '';

  const onSent = (result) => {
    const groupNumber = result?.groupNumber ?? data?.joinGroup?.groupNumber;
    setSent({ groupNumber, requestId: result?.request?.id || result?.request?._id || null });
    setToast(`Swap request sent for group ${groupNumber}.`);
    reload();
  };

  const termPicker =
    terms.length > 0 && shownTermId ? (
      <Dropdown
        label="Term"
        prefix
        anyLabel={null}
        value={shownTermId}
        options={terms.map((t) => ({ value: String(t._id), label: termLabel(t) }))}
        onChange={(value) => setParam('academicTermId', value)}
      />
    ) : null;

  const joinBox =
    roleKey === 'normalStudent' && data ? (
      <JoinGroup friend={data.friend} joinGroup={data.joinGroup} termId={termId} sent={sent} onSent={onSent} onRefused={reload} />
    ) : null;

  return (
    <Shell
      path={[roleKey === 'advisingStudent' ? 'ADVISING_STUDENT' : 'NORMAL_STUDENT', 'FRIENDS', friend?.fullName || 'FRIEND']}
      backTo="/friends"
      help="Compare with mine shows both timetables side by side. Classes you share are marked Shared."
    >
      <PageHead
        title={friend?.fullName || 'Friend'}
        subtitle={subtitle || undefined}
        actions={termPicker}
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
