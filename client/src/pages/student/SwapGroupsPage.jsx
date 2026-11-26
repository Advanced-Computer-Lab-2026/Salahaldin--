import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import SwapHead, { SwapBlockStrip, swapBlock, useAcceptCount, useSwapForm } from '../../components/swap/SwapHead.jsx';
import { Empty } from '../../components/paper/NextBox.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { termName } from '../../utils/academicTerms.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { DAYS, SLOT_STYLE, SLOT_TYPES, termLabel } from '../../utils/offerings.js';
import { hoursLabel } from '../../utils/courses.js';
import './SwapGroupsPage.css';

const groupTitle = (g) => `Group ${g.groupNumber}`;
const lectureLabel = (g) => (g.lectureGroups?.length ? `${g.lectureGroups.length === 1 ? 'Group' : 'Groups'} ${g.lectureGroups.join(', ')}` : '—');
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);
const sessionKey = (s) => String(s.slotId ?? `${s.code}-${s.type}-${s.groupNumber}-${s.day}-${s.startTime}`);

const sessionsOf = (group) =>
  (group?.courses || [])
    .flatMap((c) => (c.slots || []).map((slot) => ({ ...slot, code: c.course?.courseCode, name: c.course?.courseName })))
    .sort(
      (a, b) =>
        DAYS.indexOf(a.day) - DAYS.indexOf(b.day) ||
        String(a.startTime).localeCompare(String(b.startTime)) ||
        SLOT_TYPES.indexOf(a.type) - SLOT_TYPES.indexOf(b.type)
    );

const slotsOf = (g) => (g.courses || []).flatMap((c) => c.slots || []);
const classDays = (g) => DAYS.filter((day) => slotsOf(g).some((slot) => slot.day === day));
const shortDay = (day) => day.slice(0, 3);

const groupColumns = (selectedKey, toggle) => [
  { key: 'group', header: 'Group', width: '130px', render: (g) => <span className="nm">{groupTitle(g)}</span> },
  {
    key: 'days',
    header: 'Days with classes',
    width: 'minmax(0,1fr)',
    phone: 'line',
    render: (g) => classDays(g).map(shortDay).join(', ') || '—'
  },
  { key: 'sessions', header: 'Sessions', width: '110px', phone: 'line', phonePrefix: 'Sessions', render: (g) => slotsOf(g).length },
  {
    key: 'off',
    header: 'Days off',
    width: 'minmax(0,1.5fr)',
    phone: 'line',
    phonePrefix: 'Off',
    render: (g) => {
      const on = classDays(g);
      return DAYS.filter((day) => !on.includes(day)).join(', ') || 'None';
    }
  },
  {
    key: 'week',
    header: '',
    width: '150px',
    render: (g) => {
      const open = String(g._id) === selectedKey;
      return (
        <button type="button" className="disc" aria-expanded={open} aria-controls="sg-week" onClick={() => toggle(g)}>
          <span className="bx" aria-hidden="true">
            {open ? '−' : '+'}
          </span>
          {open ? 'Hide week' : 'Show week'}
        </button>
      );
    }
  }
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

export default function SwapGroupsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKey = searchParams.get('group') || '';
  const detailsRef = useRef(null);
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const form = useSwapForm();
  const acceptCount = useAcceptCount();
  const currentTerm = useCurrentTerm();

  useEffect(() => {
    if (!user?.id) return undefined;
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    schedulesApi
      .swapGroups(user.id, undefined, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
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
  const block = swapBlock(form);
  const codesText = myCodes.join(', ');
  const noScheduleTerm = term ? termLabel(term) : currentTerm ? termName(currentTerm) : 'this term';

  useEffect(() => {
    if (selected) detailsRef.current?.focus();
  }, [selectedKey, Boolean(selected)]);

  return (
    <Shell
      path={['NORMAL_STUDENT', 'GROUP_SWAP']}
      help="You can swap your whole schedule only with a group that takes exactly your subjects. Select a group to see its week."
    >
      <SwapHead current="groups" form={form} acceptCount={acceptCount} />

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
          <div className="col u-gap-8">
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
        <section className="win">
          <div className="rescap">
            <b>No groups to swap with</b>
          </div>
          <Empty>You have no schedule in {noScheduleTerm} yet, so there is nothing to swap. Your schedule appears here once it is assigned.</Empty>
        </section>
      )}

      {view.status === 'ready' && (
        <>
          <SwapBlockStrip block={groups.length > 0 ? block : null} current="groups" />

          <section className="win" aria-label="Groups you can swap with">
            <div className="rescap">
              <b>{groups.length > 0 ? `${groups.length} ${groups.length === 1 ? 'group' : 'groups'} you can swap with` : 'No groups to swap with'}</b>
              {groups.length > 0 && (
                <>
                  <span className="sp" />
                  <span className="mut">
                    Only groups with exactly your {myCodes.length} {myCodes.length === 1 ? 'course' : 'courses'}: {codesText}
                  </span>
                </>
              )}
            </div>
            {groups.length > 0 ? (
              <DataTable
                label="Groups you can swap with"
                className="sg-table"
                columns={groupColumns(selected ? selectedKey : '', selectGroup)}
                rows={groups}
                getRowKey={(g) => String(g._id)}
                selectedKey={selected ? selectedKey : undefined}
              />
            ) : (
              <Empty>
                No other group takes exactly your {myCodes.length} {myCodes.length === 1 ? 'course' : 'courses'}
                {codesText ? ` (${codesText})` : ''} this term, so there is no group to swap with.
              </Empty>
            )}
          </section>

          {selected && (
            <Window id="sg-week" title={`${groupTitle(selected)} · weekly schedule`} icon="cal" bodyClassName="win-b col sg-details">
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
                <dt>Lectures with</dt>
                <dd>{lectureLabel(selected)}</dd>
                <dt>Courses</dt>
                <dd>{(selected.courses || []).length}</dd>
                <dt>Credit hours</dt>
                <dd>{hoursLabel(selected.totalCreditHours)}</dd>
              </dl>
              <WeeklyCalendar
                compact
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
