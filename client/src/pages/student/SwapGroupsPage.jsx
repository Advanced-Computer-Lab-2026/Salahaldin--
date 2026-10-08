import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { DAYS, SLOT_STYLE, SLOT_TYPES, slotSummary, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import { deadlineOpen } from '../../utils/academicTerms.js';
import { formatDate } from '../../utils/formatDate.js';
import './SwapGroupsPage.css';

const codeOf = (entry) =>
  String(entry.course?.courseCode || '')
    .trim()
    .toUpperCase();
const codeSet = (courses = []) => [...new Set(courses.map(codeOf).filter(Boolean))].sort();
const sameCodes = (a, b) => a.length === b.length && a.every((code, i) => code === b[i]);
const groupKey = (g) => String(g._id ?? `${g.major}-${g.semester}-${g.groupNumber}`);
const groupTitle = (g) => `Group ${g.groupNumber}`;
const hoursOf = (g) => g.totalCreditHours ?? (g.courses || []).reduce((sum, c) => sum + (c.course?.creditHours || 0), 0);
const sessionKey = (s) => String(s.slotId ?? `${s.code}-${s.type}-${s.groupNumber}-${s.day}-${s.startTime}`);
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);

// Every session of a group, one row each, in week order.
const sessionsOf = (group) =>
  (group?.courses || [])
    .flatMap((c) => (c.slots || []).map((slot) => ({ ...slot, code: c.course?.courseCode, name: c.course?.courseName })))
    .sort(
      (a, b) =>
        DAYS.indexOf(a.day) - DAYS.indexOf(b.day) ||
        String(a.startTime).localeCompare(String(b.startTime)) ||
        SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type)
    );

const GROUP_COLUMNS = [
  { key: 'group', header: 'Group', width: '130px', render: (g) => <b>{groupTitle(g)}</b> },
  {
    key: 'who',
    header: 'Major · semester',
    width: 'minmax(0,1fr)',
    render: (g) => (g.major ? `${g.major}${g.semester != null ? ` · Semester ${g.semester}` : ''}` : '—')
  },
  { key: 'sessions', header: 'Sessions', width: 'minmax(0,1fr)', render: (g) => slotSummary((g.courses || []).flatMap((c) => c.slots || [])) },
  { key: 'hours', header: 'Credit hours', width: '150px', render: (g) => hoursOf(g) }
];

const SESSION_COLUMNS = [
  { key: 'day', header: 'Day', width: '130px', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '130px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'code', header: 'Course', width: 'minmax(0,1.4fr)', render: (s) => `${s.code || '—'}${s.name ? ` · ${s.name}` : ''}` },
  {
    key: 'type',
    header: 'Type',
    width: '140px',
    render: (s) => <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`.trim()}>{s.type}</span>
  },
  { key: 'group', header: 'Group', width: 'minmax(0,1fr)', render: (s) => sessionGroup(s) },
  { key: 'room', header: 'Room', width: '110px', render: (s) => s.room || '—' }
];

// Normal Student "Group swap". req 34: the groups I could swap my whole schedule with, each with its complete
// lecture, tutorial and lab schedule. Only standard groups of the same term whose course codes exactly match
// mine (no extra, no missing subject) are eligible; the server decides that, and the page checks it again.
// My own schedule (req 32) gives my group and my subjects. The chosen group is kept in the URL (?group=<id>).
// Submitting a swap request is req 35.
export default function SwapGroupsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKey = searchParams.get('group') || '';
  const detailsRef = useRef(null);
  const [mine, setMine] = useState({ status: 'loading', data: null, error: '' });
  const [swap, setSwap] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user?.id) return undefined;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setMine({ status: 'loading', data: null, error: '' });
    setSwap({ status: 'loading', data: null, error: '' });
    schedulesApi
      .normal(user.id, undefined, options)
      .then((data) => setMine({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setMine({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    schedulesApi
      .swapGroups(user.id, undefined, options)
      .then((data) => setSwap({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 501: the server does not list swap groups yet.
        setSwap({ status: err.status === 501 ? 'unavailable' : err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [user?.id, reloadKey]);

  const schedule = mine.data;
  const myCodes = codeSet(schedule?.courses);
  const myGroup = swap.data?.currentGroupNumber ?? schedule?.groupNumber ?? null;
  const groups = (swap.data?.groups || [])
    .filter((g) => g.groupNumber !== myGroup && (myCodes.length === 0 || sameCodes(codeSet(g.courses), myCodes)))
    .sort((a, b) => a.groupNumber - b.groupNumber || String(a.major).localeCompare(String(b.major)));
  const selected = groups.find((g) => groupKey(g) === selectedKey) || null;
  const sessions = sessionsOf(selected);
  const deadline = swap.data?.swapDeadline;
  const term = schedule?.academicTerm || swap.data?.academicTerm;

  const selectGroup = (g) => setSearchParams(groupKey(g) === selectedKey ? {} : { group: groupKey(g) });
  const closeDetails = () => setSearchParams({});

  // Opening a group moves focus (and the scroll) to its schedule.
  useEffect(() => {
    if (selected) detailsRef.current?.focus();
  }, [selectedKey, Boolean(selected)]); // eslint-disable-line react-hooks/exhaustive-deps

  const loading = mine.status === 'loading' || swap.status === 'loading';
  const retry = () => setReloadKey((k) => k + 1);

  return (
    <Shell
      path={['NORMAL_STUDENT', 'GROUP_SWAP']}
      showBack={false}
      tip="You can swap your whole schedule only with a group that takes exactly your subjects. Select a group to see its week."
      keybar={[
        { label: 'TERM', value: term ? termLabel(term) : '–' },
        { label: 'MY GROUP', value: myGroup != null ? `${myGroup}` : '–' },
        { label: 'ELIGIBLE GROUPS', value: swap.status === 'ready' ? `${groups.length}` : '–' }
      ]}
    >
      <PageHead
        title="Group swap"
        subtitle={term ? `${termLabel(term)}${myGroup != null ? ` · Your group ${myGroup}` : ''}` : 'Groups you can swap your whole schedule with.'}
      />

      {loading && (
        <p className="mut" role="status">
          Loading swap groups…
        </p>
      )}

      {!loading && mine.status === 'error' && <LoadError title="Could not load your schedule" message={mine.error} onRetry={retry} />}

      {!loading && mine.status === 'none' && (
        <Window title="Swap groups" icon="list">
          <div className="empty">
            <b className="px">No schedule yet</b>
            <br />
            You have no schedule for this term yet, so there is nothing to swap. Once the Coordinator assigns you to a study group, the groups you can
            swap with show here.
          </div>
        </Window>
      )}

      {!loading && mine.status === 'ready' && (
        <>
          <div className="g3 sg-stats">
            <div className="win sg-stat">
              <div className="win-b">
                <span className="px">Your group</span>
                <b>{myGroup != null ? `Group ${myGroup}` : '—'}</b>
              </div>
            </div>
            <div className="win sg-stat">
              <div className="win-b">
                <span className="px">Your subjects</span>
                <b>{myCodes.length}</b>
              </div>
            </div>
            <div className="win sg-stat">
              <div className="win-b">
                <span className="px">Swap deadline</span>
                <b>{deadline ? formatDate(deadline) : '—'}</b>
                {deadline && <span className={`chip ${deadlineOpen(deadline) ? 'green' : 'red'}`}>{deadlineOpen(deadline) ? 'Open' : 'Passed'}</span>}
              </div>
            </div>
          </div>

          <div className="alert info" role="note">
            <i className="ic ic-list lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <span>
                Only groups this term with exactly your subjects are shown, with no extra and no missing subject. Your subjects:{' '}
                <b>{myCodes.length ? myCodes.join(', ') : 'none'}</b>.
              </span>
            </div>
          </div>

          {swap.status === 'error' && <LoadError title="Could not load the swap groups" message={swap.error} onRetry={retry} />}

          {(swap.status === 'unavailable' || swap.status === 'none') && (
            <Window title="Swap groups" icon="list">
              <div className="empty">
                <b className="px">{swap.status === 'unavailable' ? 'Not available yet' : 'No swap groups'}</b>
                <br />
                {swap.status === 'unavailable'
                  ? 'The list of groups you can swap with is not available yet. Please check again later.'
                  : 'There are no groups to swap with for this term.'}
              </div>
            </Window>
          )}

          {swap.status === 'ready' && (
            <Window title={`Groups you can swap with · ${termLabel(term)}`} icon="list" bodyClassName="win-b col">
              <DataTable
                label="Groups you can swap with"
                className="sg-table"
                columns={GROUP_COLUMNS}
                rows={groups}
                getRowKey={groupKey}
                onRowClick={selectGroup}
                getRowLabel={(g) => `Show the weekly schedule of ${groupTitle(g)}`}
                selectedKey={selected ? selectedKey : undefined}
                emptyTitle="No eligible groups"
                emptyMessage="No other group this term takes exactly your subjects, so there is no group to swap with."
              />
              {groups.length > 0 && !selected && <p className="mut">Select a group to see its lectures, tutorials and labs.</p>}
            </Window>
          )}

          {selected && (
            <Window title={`${groupTitle(selected)} · weekly schedule`} icon="cal" bodyClassName="win-b col sg-details">
              <div className="row wrap sg-details-head">
                <h2 className="h2" tabIndex={-1} ref={detailsRef}>
                  {groupTitle(selected)}
                  {selected.major ? ` · ${selected.major}${selected.semester != null ? ` semester ${selected.semester}` : ''}` : ''}
                </h2>
                <button type="button" className="btn sm" onClick={closeDetails}>
                  <i className="ic ic-x" aria-hidden="true" />
                  Close schedule
                </button>
              </div>
              <dl className="dl">
                <dt>Courses</dt>
                <dd>{(selected.courses || []).length}</dd>
                <dt>Credit hours</dt>
                <dd>{hoursLabel(hoursOf(selected))}</dd>
              </dl>
              <WeeklyCalendar
                label={`Weekly schedule of ${groupTitle(selected)}`}
                sessions={sessions.map((s) => ({
                  key: sessionKey(s),
                  type: s.type,
                  groupNumber: s.groupNumber,
                  code: s.code,
                  room: s.room,
                  day: s.day,
                  startTime: s.startTime,
                  endTime: s.endTime
                }))}
              />
              <DataTable
                label={`Sessions of ${groupTitle(selected)}`}
                className="sg-table sg-sessions"
                columns={SESSION_COLUMNS}
                rows={sessions}
                getRowKey={sessionKey}
                emptyTitle="No sessions"
                emptyMessage="This group has no lecture, tutorial or lab yet."
              />
            </Window>
          )}
        </>
      )}
    </Shell>
  );
}

function LoadError({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">{title}</b>
        <span>{message}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
