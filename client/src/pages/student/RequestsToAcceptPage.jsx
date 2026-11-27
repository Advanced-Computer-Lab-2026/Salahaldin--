import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import Window from '../../components/ui/Window.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import Toast from '../../components/ui/Toast.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import { SortHead, useSort } from '../../components/s3/sortHead.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { Empty } from '../../components/paper/NextBox.jsx';
import SwapHead, { useSwapForm } from '../../components/swap/SwapHead.jsx';
import { closedSentence, groupDays } from '../../utils/swap.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import CompleteSwapModal from '../../components/swap/CompleteSwapModal.jsx';
import { dateCell } from '../../components/requests/requestCells.jsx';
import { swapRequestsApi } from '../../services/swapRequestsApi.js';
import './RequestsToAcceptPage.css';

const groupText = (n) => (n == null ? null : `Group ${n}`);

const time = (r) => {
  const t = Date.parse(r?.submittedAt);
  return Number.isNaN(t) ? Infinity : t;
};
const oldestFirst = (rows) => [...rows].sort((a, b) => time(a) - time(b));

const sessionsOf = (schedule) =>
  (schedule?.courses || []).flatMap((c) =>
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

export default function RequestsToAcceptPage() {
  const { key: locationKey } = useLocation();
  // Opened by link or refresh: Back has no history, so it goes to the parent page.
  const [openedDirectly] = useState(locationKey === 'default');
  const [searchParams, setSearchParams] = useSearchParams();
  const openId = searchParams.get('request') || '';
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [completing, setCompleting] = useState(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [formKey, setFormKey] = useState(0);
  const form = useSwapForm(formKey);
  const openRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.status === 'ready' ? 'refreshing' : 'loading', error: '' }));
    swapRequestsApi
      .open({ signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setView({ status: err.status === 404 ? 'none' : 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [loadKey]);

  const data = view.data;
  const ready = view.status === 'ready' || view.status === 'refreshing';
  const rows = useMemo(() => oldestFirst(Array.isArray(data?.requests) ? data.requests : []), [data]);
  const myGroup = data?.myGroup ?? null;
  const opened = ready ? rows.find((r) => String(r.id) === openId) || null : null;

  // Opened from a link (for example a notification): bring that row into view.
  useEffect(() => {
    if (opened) openRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [Boolean(opened)]);

  const retry = () => setLoadKey((k) => k + 1);
  const setOpen = (id, push = true) => setSearchParams(id ? { request: id } : {}, { replace: !push });
  const toggleSchedule = (r) => setOpen(String(r.id) === openId ? '' : String(r.id));

  const onCompleted = (result) => {
    const to = result?.myGroup ?? completing.requesterGroup;
    setToast(`Swap completed. You are now in ${groupText(to) || 'the new group'}.`);
    setCompleting(null);
    setFormKey((key) => key + 1);
    setOpen('', false);
    retry();
  };

  const onRefused = () => {
    setOpen('', false);
    retry();
  };

  const acceptCount = ready && !data?.reason ? rows.length : 0;
  const emptyText =
    view.status === 'none'
      ? cleanMessage(view.error, 'You have no schedule this term yet, so there is nothing to swap.')
      : data?.reason
        ? closedSentence(data.reason)
        : 'No other student wants to move into your group right now.';
  const [q, setQ] = useState('');
  const [offDay, setOffDay] = useState('');
  const { sort, onSort, sortRows } = useSort('when', 'asc', ['off']);
  const shown = sortRows(
    rows.filter((r) => (!q.trim() || String(r.requesterGroup ?? '').includes(q.trim().replace(/^group\s*/i, ''))) && (!offDay || groupDays(r.schedule).off.includes(offDay))),
    { group: (r) => Number(r.requesterGroup) || 0, off: (r) => groupDays(r.schedule).off.length, when: (r) => time(r) }
  );
  const { pageRows, pager } = usePagedRows(shown, { id: 'swapAccept', resetKey: JSON.stringify([q, offDay, sort]) });
  const dayOptions = [...new Set(rows.flatMap((r) => groupDays(r.schedule).off))].map((d) => ({ value: d, label: d }));
  const showEmpty = view.status === 'none' || (ready && (Boolean(data?.reason) || rows.length === 0));
  const caption = view.status === 'none' ? 'No schedule yet' : data?.reason ? 'Swaps are closed' : 'No requests to accept';

  return (
    <Shell path={['NORMAL_STUDENT', 'GROUP_SWAP', 'REQUESTS_TO_ACCEPT']} backTo={openedDirectly ? '/student/swap' : undefined}>
      <SwapHead current="accept" form={form} acceptCount={acceptCount} />

      {view.status === 'loading' && (
        <Window title="Requests to accept" icon="inbox">
          <div className="col rta-state" role="status">
            <p className="px rta-loading">
              Loading
              <span className="cur" />
            </p>
          </div>
        </Window>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col rta-alert-text">
            <b className="px">Could not load the requests</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={retry}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {showEmpty && (
        <section className="win" aria-label="Requests to accept">
          <div className="rescap">
            <b>{caption}</b>
          </div>
          <Empty>{emptyText}</Empty>
        </section>
      )}

      {ready && !data?.reason && rows.length > 0 && (
        <section className="win s3" aria-labelledby="rta-cap">
          <DefsToolbar
            search={{ label: 'Search requests', placeholder: 'Group number', value: q, onChange: setQ }}
            filters={dayOptions.length ? [{ key: 'off', label: 'Day off', value: offDay, options: dayOptions, onChange: setOffDay }] : []}
            onClearAll={() => {
              setQ('');
              setOffDay('');
            }}
          />
          <div className="rescap" aria-live="polite">
            <b id="rta-cap">
              {view.status === 'refreshing'
                ? 'Loading…'
                : `${shown.length} of ${rows.length} ${rows.length === 1 ? 'student wants' : 'students want'} to move into your group`}
            </b>
          </div>
          <div className="tbl rta-list" role="list" aria-labelledby="rta-cap">
            <div className="th tr rta-row" role="presentation">
              <span>
                <SortHead label="Group" sortKey="group" sort={sort} onSort={onSort} />
              </span>
              <span>
                <SortHead label="Days off" sortKey="off" sort={sort} onSort={onSort} />
              </span>
              <span>
                <SortHead label="Submitted" sortKey="when" sort={sort} onSort={onSort} />
              </span>
              <span />
            </div>
            {pageRows.length === 0 && <p className="cap">No request matches these filters.</p>}
            {pageRows.map((r) => {
              const key = String(r.id);
              const seen = key === openId;
              const theirs = groupText(r.requesterGroup) || 'their group';
              const off = groupDays(r.schedule).off;
              return (
                <Fragment key={key}>
                  <div className={`tr rta-row ${seen ? 'sel' : ''}`.trim()} role="listitem" ref={seen ? openRef : undefined}>
                    <b className="nm">{theirs}</b>
                    <span className="rta-off">
                      {off.length > 0 ? (
                        <>
                          <span className="mut">Off</span>
                          {off.map((day) => (
                            <span key={day} className="chip plain rta-day">
                              {day}
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className="mut">No day off</span>
                      )}
                    </span>
                    <span className="rta-when">{dateCell(r.submittedAt)}</span>
                    <span className="rta-acts">
                      <button
                        type="button"
                        className="rta-see"
                        aria-expanded={seen}
                        aria-controls={seen ? `rta-sched-${key}` : undefined}
                        aria-label={`${seen ? 'Hide' : 'See'} ${theirs}'s schedule`}
                        onClick={() => toggleSchedule(r)}
                      >
                        {seen ? 'Hide schedule' : 'See schedule'}
                      </button>
                      <button type="button" className="btn sm pri" aria-haspopup="dialog" onClick={() => setCompleting(r)}>
                        Complete swap…
                      </button>
                    </span>
                  </div>
                  {seen && (
                    <div className="rta-sched" id={`rta-sched-${key}`}>
                      <WeeklyCalendar compact label={`Weekly schedule of ${theirs}`} sessions={sessionsOf(r.schedule)} />
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
          {pager.total > 0 && (
            <div className="lp-foot">
              <ListPager pager={pager} />
            </div>
          )}
        </section>
      )}

      <Toast message={toast} onClose={closeToast} />

      {completing && (
        <CompleteSwapModal request={completing} myGroup={myGroup} onClose={() => setCompleting(null)} onDone={onCompleted} onRefused={onRefused} />
      )}
    </Shell>
  );
}
