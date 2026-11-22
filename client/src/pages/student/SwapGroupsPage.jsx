import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import SwapTabs from '../../components/swap/SwapTabs.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { DAYS, SLOT_STYLE, SLOT_TYPES, slotSummary, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import './SwapGroupsPage.css';

const groupTitle = (g) => `Group ${g.groupNumber}`;
const lectureLabel = (g) => (g.lectureGroups?.length ? `${g.lectureGroups.length === 1 ? 'Group' : 'Groups'} ${g.lectureGroups.join(', ')}` : '—');
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);
const sessionKey = (s) => String(s.slotId ?? `${s.code}-${s.type}-${s.groupNumber}-${s.day}-${s.startTime}`);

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
  { key: 'lectures', header: 'Lectures with', width: 'minmax(0,1fr)', render: lectureLabel },
  { key: 'sessions', header: 'Sessions', width: 'minmax(0,1fr)', render: (g) => slotSummary((g.courses || []).flatMap((c) => c.slots || [])) },
  { key: 'hours', header: 'Credit hours', width: '150px', render: (g) => g.totalCreditHours ?? '—' }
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
// lecture, tutorial and lab schedule. The server (GET /normalSchedules/:id/swap-eligible-groups) returns only
// standard groups of the same term and major whose course codes exactly match mine, without my own group.
// The chosen group is kept in the URL (?group=<id>). Submitting a swap request is req 35.
export default function SwapGroupsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKey = searchParams.get('group') || '';
  const detailsRef = useRef(null);
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user?.id) return undefined;
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    schedulesApi
      .swapGroups(user.id, undefined, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // 404: no schedule this term yet, so there is nothing to swap.
        setView({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [user?.id, reloadKey]);

  const data = view.data;
  const term = data?.academicTerm;
  const myGroup = data?.currentGroup?.groupNumber ?? null;
  const myCodes = data?.currentGroup?.courseCodes || [];
  const groups = data?.groups || [];
  const selected = groups.find((g) => String(g._id) === selectedKey) || null;
  const sessions = sessionsOf(selected);

  const selectGroup = (g) => setSearchParams(String(g._id) === selectedKey ? {} : { group: String(g._id) });
  const closeDetails = () => setSearchParams({});

  // Opening a group moves focus (and the scroll) to its schedule.
  useEffect(() => {
    if (selected) detailsRef.current?.focus();
  }, [selectedKey, Boolean(selected)]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Shell
      path={['NORMAL_STUDENT', 'GROUP_SWAP']}
      tip="You can swap your whole schedule only with a group that takes exactly your subjects. Select a group to see its week."
      keybar={[
        { label: 'TERM', value: term ? termLabel(term) : '–' },
        { label: 'MY GROUP', value: myGroup != null ? `${myGroup}` : '–' },
        { label: 'ELIGIBLE GROUPS', value: view.status === 'ready' ? `${groups.length}` : '–' }
      ]}
    >
      <PageHead
        title="Group swap"
        subtitle={term ? `${termLabel(term)}${myGroup != null ? ` · Your group ${myGroup}` : ''}` : 'Groups you can swap your whole schedule with.'}
      />
      <SwapTabs current="groups" />

      {view.status === 'loading' && (
        <Window title="Swap groups" icon="list">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the swap groups</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'none' && (
        <Window title="Swap groups" icon="list">
          <div className="empty">
            <b className="px">No schedule yet</b>
            <br />
            You have no schedule for this term yet, so there is nothing to swap. Once the Coordinator assigns you to a study group, the groups you can
            swap with show here.
          </div>
        </Window>
      )}

      {view.status === 'ready' && (
        <>
          <div className="g3">
            <div className="kpi">
              <span>Your group</span>
              <b>{myGroup != null ? `Group ${myGroup}` : '—'}</b>
              <small>{termLabel(term)}</small>
            </div>
            <div className="kpi">
              <span>Your subjects</span>
              <b>{myCodes.length}</b>
              <small>{myCodes.length === 1 ? 'course' : 'courses'}</small>
            </div>
            <div className="kpi">
              <span>Eligible groups</span>
              <b>{groups.length}</b>
              <small>Same subjects, same major</small>
            </div>
          </div>

          <div className="alert info" role="note">
            <i className="ic ic-list lg" aria-hidden="true" />
            <span>
              Only groups this term with exactly your subjects are shown, with no extra and no missing subject. Your subjects:{' '}
              <b>{myCodes.length ? myCodes.join(', ') : 'none'}</b>.
            </span>
          </div>

          <Window title={`Groups you can swap with · ${termLabel(term)}`} icon="list" bodyClassName="win-b col">
            <DataTable
              label="Groups you can swap with"
              className="sg-table"
              columns={GROUP_COLUMNS}
              rows={groups}
              getRowKey={(g) => String(g._id)}
              onRowClick={selectGroup}
              getRowLabel={(g) => `Show the weekly schedule of ${groupTitle(g)}`}
              selectedKey={selected ? selectedKey : undefined}
              emptyTitle="No eligible groups"
              emptyMessage="No other group this term takes exactly your subjects, so there is no group to swap with."
            />
            {groups.length > 0 && !selected && <p className="mut">Select a group to see its lectures, tutorials and labs.</p>}
          </Window>

          {selected && (
            <Window title={`${groupTitle(selected)} · weekly schedule`} icon="cal" bodyClassName="win-b col sg-details">
              <div className="row wrap sg-details-head">
                <h2 className="h2" tabIndex={-1} ref={detailsRef}>
                  {groupTitle(selected)} · lectures with {lectureLabel(selected).toLowerCase()}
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
                <dd>{hoursLabel(selected.totalCreditHours)}</dd>
              </dl>
              <WeeklyCalendar
                label={`Weekly schedule of ${groupTitle(selected)}`}
                sessions={sessions.map((s) => ({
                  key: sessionKey(s),
                  type: s.type,
                  groupNumber: s.groupNumber,
                  code: s.code,
                  name: s.name,
                  room: s.room,
                  day: s.day,
                  startTime: s.startTime,
                  endTime: s.endTime
                }))}
              />
              <DataTable
                label={`Sessions of ${groupTitle(selected)}`}
                className="sg-table"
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
