import { Fragment, useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { SortHead, useSort } from '../../components/s3/sortHead.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import SwapHead, { SwapBlockStrip, swapBlock, useAcceptCount, useSwapForm } from '../../components/swap/SwapHead.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { termName } from '../../utils/academicTerms.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { schedulesApi } from '../../services/schedulesApi.js';
import { DAYS, SLOT_STYLE, SLOT_TYPES, termLabel } from '../../utils/offerings.js';
import './SwapGroupsPage.css';

const groupTitle = (g) => `Group ${g.groupNumber}`;
const lectureLabel = (g) => (g.lectureGroups?.length ? `${g.lectureGroups.length === 1 ? 'group' : 'groups'} ${g.lectureGroups.join(', ')}` : '');
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);
const sessionKey = (s) => String(s.slotId ?? `${s.code}-${s.type}-${s.groupNumber}-${s.day}-${s.startTime}`);
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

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
const daysOff = (g) => {
  const on = new Set(slotsOf(g).map((slot) => slot.day));
  return DAYS.filter((day) => !on.has(day));
};

const SESSION_COLUMNS = [
  { key: 'day', header: 'Day', width: '110px', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '120px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'code', header: 'Course', width: 'minmax(0,1.4fr)', render: (s) => `${s.code || '—'}${s.name ? ` · ${s.name}` : ''}` },
  {
    key: 'type',
    header: 'Type',
    width: '130px',
    render: (s) => <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`.trim()}>{s.type}</span>
  },
  { key: 'group', header: 'Group', width: 'minmax(0,1fr)', render: (s) => sessionGroup(s) },
  { key: 'room', header: 'Room', width: '100px', render: (s) => s.room || '—' }
];

function GroupWeek({ group, onClose, headingRef }) {
  const [asList, setAsList] = useState(false);
  const sessions = sessionsOf(group);
  const lectures = lectureLabel(group);
  return (
    <div className="sg-week" id={`sg-week-${group._id}`} role="region" aria-label={`Weekly schedule of ${groupTitle(group)}`}>
      <div className="sg-week-head">
        <h2 className="h2" tabIndex={-1} ref={headingRef}>
          {groupTitle(group)}’s week
        </h2>
        {lectures && <span className="mut">Lectures with {lectures}</span>}
        <span className="u-f-1" />
        <button type="button" className="btn sm" aria-pressed={asList} onClick={() => setAsList((v) => !v)}>
          {asList ? 'Calendar view' : 'List view'}
        </button>
        <button type="button" className="btn sm" onClick={onClose} aria-label={`Close ${groupTitle(group)}’s week`}>
          <i className="ic ic-x" aria-hidden="true" />
        </button>
      </div>
      {asList ? (
        <DataTable
          label={`Sessions of ${groupTitle(group)}`}
          className="sg-sessions"
          columns={SESSION_COLUMNS}
          rows={sessions}
          getRowKey={sessionKey}
          emptyFloppy
          emptyTitle="No sessions"
          emptyMessage="This group has no lecture, tutorial or lab yet."
        />
      ) : (
        <WeeklyCalendar
          compact
          label={`Weekly schedule of ${groupTitle(group)}`}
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
      )}
    </div>
  );
}

export default function SwapGroupsPage() {
  const { key: locationKey } = useLocation();
  const [openedDirectly] = useState(locationKey === 'default');
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedKey = searchParams.get('group') || '';
  const headingRef = useRef(null);
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [showCodes, setShowCodes] = useState(false);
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
  const myCodes = data?.currentGroup?.courseCodes || [];
  const groups = data?.groups || [];
  const selected = groups.find((g) => String(g._id) === selectedKey) || null;

  const [q, setQ] = useState('');
  const [offDay, setOffDay] = useState('');
  const { sort, onSort, sortRows } = useSort('group', 'asc', ['off']);
  const shownGroups = sortRows(
    groups.filter((g) => (!q.trim() || String(g.groupNumber).includes(q.trim().replace(/^group\s*/i, ''))) && (!offDay || daysOff(g).includes(offDay))),
    { group: (g) => Number(g.groupNumber) || 0, off: (g) => daysOff(g).length }
  );
  const { pageRows, pager } = usePagedRows(shownGroups, { id: 'swapGroups', resetKey: JSON.stringify([q, offDay, sort]) });

  const toggleGroup = (g) => setSearchParams(String(g._id) === selectedKey ? {} : { group: String(g._id) });
  const closeWeek = () => setSearchParams({});
  const block = swapBlock(form);
  const coursesText = plural(myCodes.length, 'course');
  const noScheduleTerm = term ? termLabel(term) : currentTerm ? termName(currentTerm) : 'this term';

  useEffect(() => {
    if (selected) headingRef.current?.focus();
  }, [selectedKey, Boolean(selected)]);

  return (
    <Shell
      path={['NORMAL_STUDENT', 'GROUP_SWAP']}
      backTo={openedDirectly ? '/student/schedule' : undefined}
      help="You can swap your whole schedule only with a group that takes exactly your courses. Pick a group to see its week."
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
          <EmptyState title="No schedule yet">You have no schedule in {noScheduleTerm} yet. Your schedule appears here once it is assigned.</EmptyState>
        </section>
      )}

      {view.status === 'ready' && (
        <>
          <SwapBlockStrip block={groups.length > 0 ? block : null} current="groups" />

          <section className="win s3" aria-label="Groups you can swap with">
            {groups.length > 0 && (
              <DefsToolbar
                search={{ label: 'Search groups', placeholder: 'Group number', value: q, onChange: setQ }}
                filters={[{ key: 'off', label: 'Day off', value: offDay, options: DAYS.map((d) => ({ value: d, label: d })), onChange: setOffDay }]}
                onClearAll={() => {
                  setQ('');
                  setOffDay('');
                }}
              />
            )}
            <div className="rescap sg-cap">
              <b>{groups.length > 0 ? `${shownGroups.length} of ${plural(groups.length, 'group')} you can swap with` : 'Groups you can swap with'}</b>
              {myCodes.length > 0 && (
                <span className="mut">
                  Same {coursesText} as you{' '}
                  <button type="button" className="tgl" aria-expanded={showCodes} onClick={() => setShowCodes((v) => !v)}>
                    {showCodes ? 'hide' : 'which?'}
                    <span aria-hidden="true">{showCodes ? '▴' : '▾'}</span>
                  </button>
                </span>
              )}
            </div>
            {showCodes && myCodes.length > 0 && (
              <ul className="sg-codes" aria-label="Your courses">
                {myCodes.map((code) => (
                  <li key={code} className="chip">
                    {code}
                  </li>
                ))}
              </ul>
            )}

            {groups.length > 0 ? (
              <>
              <div className="tbl sg-list" role="group" aria-label="Groups you can swap with">
                <div className="th sg-row">
                  <span>
                    <SortHead label="Group" sortKey="group" sort={sort} onSort={onSort} />
                  </span>
                  <span>
                    <SortHead label="Days off" sortKey="off" sort={sort} onSort={onSort} />
                  </span>
                  <span aria-hidden="true" />
                </div>
                {pageRows.length === 0 && <p className="cap">No group matches these filters.</p>}
                {pageRows.map((g) => {
                  const key = String(g._id);
                  const open = key === selectedKey;
                  const off = daysOff(g);
                  return (
                    <Fragment key={key}>
                      <button
                        type="button"
                        className={`tr sg-row ${open ? 'sel' : ''}`.trim()}
                        aria-expanded={open}
                        aria-controls={open ? `sg-week-${key}` : undefined}
                        onClick={() => toggleGroup(g)}
                      >
                        <span className="nm">{groupTitle(g)}</span>
                        <span className="sg-off">
                          {off.length > 0 ? (
                            off.map((day) => (
                              <span key={day} className="chip plain sg-day">
                                {day.slice(0, 3)}
                              </span>
                            ))
                          ) : (
                            <span className="mut">None</span>
                          )}
                        </span>
                        <span className="sg-mark" aria-hidden="true">
                          {open ? '▾' : '▸'}
                        </span>
                      </button>
                      {open && <GroupWeek group={g} onClose={closeWeek} headingRef={headingRef} />}
                    </Fragment>
                  );
                })}
              </div>
              {pager.total > 0 && (
                <div className="lp-foot">
                  <ListPager pager={pager} />
                </div>
              )}
              </>
            ) : (
              <EmptyState title="No groups to swap with">No other group takes exactly your {coursesText} this term.</EmptyState>
            )}
          </section>
        </>
      )}
    </Shell>
  );
}
