import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/ui/Modal.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { SHORT_DAY, dayMonth } from '../../utils/swap.js';
import EmptyState from '../../components/ui/EmptyState.jsx';
import WeeklyCalendar from '../../components/ui/WeeklyCalendar.jsx';
import './BuilderSlotsModal.css';

const TYPES = ['Lecture', 'Tutorial', 'Lab'];
const shortDay = (day) => SHORT_DAY[day] || day || '';
const title = (type, n) => `${type} ${n ?? '?'}`;

function fullest(group) {
  const sessions = group.sessions || [];
  return sessions.reduce((min, s) => (min && min.remainingCapacity <= s.remainingCapacity ? min : s), null);
}

function seatText(group) {
  if (group.isFull) return { text: 'Full', tone: 'full' };
  const session = fullest(group);
  if (!session || group.remainingCapacity == null) return { text: '—', tone: '' };
  return { text: `${group.remainingCapacity} of ${session.maxCapacity ?? '?'} left`, tone: group.remainingCapacity <= 3 ? 'low' : '' };
}

function slotError(err, type, groupNumber, name, removing) {
  const lc = type.toLowerCase();
  if (err.status === 0 || err.status >= 500) {
    return {
      title: removing ? `Could not remove the ${lc}` : `Could not save the ${lc}`,
      text: removing
        ? `The server did not respond. Nothing was changed; ${title(type, groupNumber)} is still assigned.`
        : 'The server did not respond. Nothing was changed. Pick it again to retry.',
      reload: false
    };
  }
  const message = err.message || '';
  if (err.status === 409 && /full|filled/i.test(message)) {
    return { title: `${title(type, groupNumber)} filled up a moment ago`, text: 'Nothing was changed. The groups below are up to date.', reload: true };
  }
  if (err.status === 409 && /changed while|reload the draft|capacity changed/i.test(message)) {
    return {
      title: 'The draft changed meanwhile',
      text: `Someone else edited ${name}'s draft. It was reloaded; check it and try again.`,
      reload: true,
      draft: true
    };
  }
  return { title: removing ? `Could not remove the ${lc}` : `Could not save the ${lc}`, text: cleanMessage(message), reload: err.status === 409 };
}

// week: the draft's chosen sessions (BuilderCourses.jsx slotSessions), shown above the groups so the schedule stays in
// sight while picking; a group picked but not assigned yet replaces this course's lecture, tutorial or lab in it.
export default function BuilderSlotsModal({ studentId, termId, course, name, week = [], locked, lockedText, pending, requestTo, onChanged, onReloadDraft, onClose }) {
  const [view, setView] = useState({ status: 'loading', groups: [], error: '' });
  const [loadKey, setLoadKey] = useState(0);
  const [picks, setPicks] = useState({});
  const [errors, setErrors] = useState({});
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState({});
  const [showWeek, setShowWeek] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    draftSchedulesApi
      .courseSlots(studentId, termId || undefined, course.id, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', groups: Array.isArray(data?.groups) ? data.groups : [], error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', groups: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [studentId, termId, course.id, loadKey]);

  useEffect(() => {
    if (view.status !== 'ready') return;
    setOpen((current) => {
      const next = { ...current };
      TYPES.forEach((type) => {
        if (next[type] !== undefined) return;
        const has = view.groups.some((g) => g.type === type);
        if (!has) return;
        const mine = view.groups.some((g) => g.type === type && g.isAssigned);
        next[type] = !mine || Boolean(pending && pending.type === type);
      });
      return next;
    });
  }, [view.status, view.groups, pending]);

  const groups = view.groups;
  const types = TYPES.filter((type) => groups.some((g) => g.type === type));
  const assigned = Object.fromEntries(types.map((type) => [type, groups.find((g) => g.type === type && g.isAssigned) || null]));
  const lecture = assigned.Lecture;
  const hasLectures = types.includes('Lecture');
  const heldParts = ['Tutorial', 'Lab'].filter((type) => assigned[type]);

  // The week with every picked (not yet assigned) group in place of this course's current one of that type.
  const previewTypes = types.filter((type) => picks[type] != null && picks[type] !== assigned[type]?.groupNumber);
  const shownWeek = [
    ...week.filter((w) => !(String(w.courseId) === String(course.id) && previewTypes.includes(w.type))),
    ...previewTypes.flatMap((type) => {
      const g = groups.find((x) => x.type === type && x.groupNumber === picks[type]);
      return (g?.sessions || []).map((x, i) => ({
        key: `preview-${type}-${g.groupNumber}-${x.slotId || i}`,
        courseId: course.id,
        type,
        code: course.code,
        name: course.name,
        room: x.room,
        day: x.day,
        startTime: x.startTime,
        endTime: x.endTime,
        groupNumber: g.groupNumber,
        preview: true
      }));
    })
  ];

  const send = async (type, body, message, removal = false) => {
    setBusy(type);
    setErrors((current) => ({ ...current, [type]: null }));
    try {
      const next = await draftSchedulesApi.slots(studentId, termId || undefined, { courseId: course.id, type, ...body });
      setPicks((current) => ({ ...current, [type]: undefined }));
      setRemoving('');
      setLoadKey((k) => k + 1);
      onChanged(next, message);
    } catch (err) {
      const failure = slotError(err, type, removal ? assigned[type]?.groupNumber : body.groupNumber, name, removal);
      setErrors((current) => ({ ...current, [type]: failure }));
      setRemoving('');
      if (failure.reload) {
        setPicks((current) => ({ ...current, [type]: undefined }));
        setLoadKey((k) => k + 1);
      }
      if (failure.draft) onReloadDraft?.();
    } finally {
      setBusy('');
    }
  };

  const sections = types.map((type) => {
    const lc = type.toLowerCase();
    const mine = assigned[type];
    const needLecture = type !== 'Lecture' && hasLectures && !lecture;
    const attached = type === 'Lecture' && mine && heldParts.length > 0;
    const pendingHere = pending && pending.type === type ? pending : null;
    const rows = needLecture
      ? []
      : groups
          .filter((g) => g.type === type)
          .filter((g) => type === 'Lecture' || !lecture || g.lectureGroup == null || g.lectureGroup === lecture.groupNumber)
          .sort((a, b) => a.groupNumber - b.groupNumber);
    const pick = picks[type];
    const picked = pick != null && pick !== mine?.groupNumber ? rows.find((g) => g.groupNumber === pick) : null;
    const error = errors[type];
    const first = mine?.sessions?.[0];
    const summary = mine
      ? `${title(type, mine.groupNumber)}${first ? ` · ${shortDay(first.day)} ${first.startTime}${first.room ? ` · ${first.room}` : ''}` : ''}${pendingHere ? ` · ${name} asked to change it` : ''}`
      : needLecture
        ? 'Not chosen · assign the lecture first'
        : 'Not chosen yet';
    const canRemove = Boolean(mine) && !locked && !pendingHere && !attached;
    const isOpen = (open[type] !== undefined ? open[type] : !mine || Boolean(pendingHere)) || pick != null || Boolean(error) || removing === type;
    const note = needLecture
      ? { text: 'Assign the lecture first: tutorials and labs come from its lecture group.', info: false }
      : pendingHere
        ? {
            text: `${name} asked to change this ${lc}${pendingHere.submittedAt ? ` (${dayMonth(pendingHere.submittedAt)})` : ''}. Answer the request first; until then it can't be changed or removed here.`,
            info: false,
            link: true
          }
        : type !== 'Lecture' && lecture
          ? { text: `Showing the ${lc}s of Lecture ${lecture.groupNumber} only.`, info: true }
          : null;

    return (
      <div key={type} className={`bsm-sec ${needLecture || locked ? 'off' : ''} ${isOpen ? '' : 'shut'}`.trim()}>
        <div className="bsm-h">
          <button type="button" className="fh" aria-expanded={isOpen} onClick={() => setOpen((current) => ({ ...current, [type]: !isOpen }))}>
            <span className="fbx" aria-hidden="true">
              {isOpen ? '−' : '+'}
            </span>
            <span className="ftx">
              <h3>{type}</h3>
              <span className={`fsum ${mine ? '' : 'bsm-miss'}`.trim()}>{summary}</span>
            </span>
          </button>
          {canRemove && (
            <button
              type="button"
              className="btn sm out-dan"
              onClick={() => {
                setRemoving(type);
                setPicks((current) => ({ ...current, [type]: undefined }));
                setErrors((current) => ({ ...current, [type]: null }));
                setOpen((current) => ({ ...current, [type]: true }));
              }}
              disabled={Boolean(busy)}
            >
              Remove {lc}…
            </button>
          )}
        </div>
        {isOpen && (
          <>
            {removing === type && mine && (
              <div className="bsm-rm" role="group" aria-label="Confirm removal">
                <span>
                  Remove {title(type, mine.groupNumber)} from {course.code}? Its seat is given back. The course stays in the draft without a {lc}.
                </span>
                <button type="button" className="btn sm" onClick={() => setRemoving('')} disabled={busy === type}>
                  Keep it
                </button>
                <button
                  type="button"
                  className="btn sm dan"
                  disabled={busy === type}
                  onClick={() =>
                    send(
                      type,
                      { action: 'remove', slotId: mine.sessions?.[0]?.slotId },
                      `${title(type, mine.groupNumber)} removed. Its seat was given back.`,
                      true
                    )
                  }
                >
                  {busy === type ? 'Removing…' : `Remove ${lc}`}
                </button>
              </div>
            )}
            {note && (
              <div className={`why ${note.info ? 'bsm-info' : ''}`.trim()} role="note">
                <i className="ic ic-warn" aria-hidden="true" />
                <span>{note.text}</span>
                {note.link && requestTo && (
                  <Link className="btn sm" to={requestTo}>
                    {name}'s request →
                  </Link>
                )}
              </div>
            )}
            {error && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <div className="col sb-g6">
                  <b className="px">{error.title}</b>
                  <span>{error.text}</span>
                </div>
              </div>
            )}
            {rows.length > 0 && (
              <div className="bsm-list" role="radiogroup" aria-label={`${type} group`}>
                {rows.map((g) => {
                  const isMine = mine?.groupNumber === g.groupNumber;
                  const clash = g.clashes?.[0];
                  const seat = seatText(g);
                  const disabled = locked || isMine || g.isFull || Boolean(clash) || attached || Boolean(pendingHere) || Boolean(busy);
                  const on = pick === g.groupNumber && !isMine;
                  const first2 = g.sessions?.[0];
                  const state = isMine
                    ? 'Assigned now'
                    : clash
                      ? `✕ Clashes with ${[clash.courseCode, String(clash.type || '').toLowerCase(), clash.groupNumber].filter((x) => x != null && x !== '').join(' ')}`
                      : g.isFull
                        ? 'No seats left'
                        : attached
                          ? 'Remove the tutorial and lab first'
                          : '✓ No clash';
                  return (
                    <button
                      key={g.groupNumber}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`pickrow bsm-row ${on ? 'on' : ''} ${isMine ? 'mine' : ''}`.trim()}
                      disabled={disabled}
                      onClick={() => {
                        setPicks((current) => ({ ...current, [type]: g.groupNumber }));
                        setErrors((current) => ({ ...current, [type]: null }));
                        setRemoving('');
                      }}
                    >
                      <span className="dot" aria-hidden="true" />
                      <b>{title(type, g.groupNumber)}</b>
                      <span>
                        {(g.sessions || []).map((s) => (
                          <span key={String(s.slotId)} className="bsm-ses">
                            {shortDay(s.day)} {s.startTime}–{s.endTime}
                          </span>
                        ))}
                      </span>
                      <span className="mut">{first2?.room || ''}</span>
                      <span className={`bsm-seat ${seat.tone}`.trim()}>{seat.text}</span>
                      <span className={`bsm-state ${isMine ? 'now' : clash || g.isFull ? 'bad' : ''}`.trim()}>{state}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {picked && !locked && (
              <div className="row bsm-go">
                <span className="mut">
                  {mine
                    ? `Gives back ${title(type, mine.groupNumber)}'s seat and takes one in ${title(type, picked.groupNumber)}, in one step.`
                    : `Takes a seat in every session of ${title(type, picked.groupNumber)}.`}
                </span>
                <button
                  type="button"
                  className="btn pri"
                  disabled={busy === type}
                  onClick={() =>
                    send(
                      type,
                      { action: mine ? 'change' : 'assign', groupNumber: picked.groupNumber },
                      mine
                        ? `${title(type, picked.groupNumber)} replaces ${title(type, mine.groupNumber)}. Seat taken.`
                        : `${title(type, picked.groupNumber)} assigned. Seat taken.`
                    )
                  }
                >
                  {busy === type ? 'Saving…' : mine ? `Move to ${title(type, picked.groupNumber)}` : `Assign ${title(type, picked.groupNumber)}`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  });

  return (
    <Modal title={`Slots for ${course.code}${course.name ? ` · ${course.name}` : ''}`} icon="cal" onClose={onClose} busy={Boolean(busy)} className="bsm-wide">
      <span className="bsm-intro">{locked ? lockedText : 'Pick a group, then assign it. Tutorials and labs come from the lecture group you choose.'}</span>
      <section className={`bsm-week ${showWeek ? '' : 'shut'}`.trim()} aria-label={`${name}'s week`}>
        <div className="bsm-h">
          <button type="button" className="fh" aria-expanded={showWeek} onClick={() => setShowWeek((v) => !v)}>
            <span className="fbx" aria-hidden="true">
              {showWeek ? '−' : '+'}
            </span>
            <span className="ftx">
              <h3>{name}&apos;s week</h3>
              <span className="fsum">{previewTypes.length ? 'The group you picked is outlined and tagged New, not saved yet' : 'The draft as it is now'}</span>
            </span>
          </button>
        </div>
        {showWeek &&
          (shownWeek.length ? (
            <WeeklyCalendar compact label={`${name}'s week${previewTypes.length ? ', with the picked group' : ''}`} sessions={shownWeek} />
          ) : (
            <p className="mut u-m-0">No lecture, tutorial or lab is chosen yet.</p>
          ))}
      </section>
      {view.status === 'loading' && (
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      )}
      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g8">
            <b className="px">Could not load the slots</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setLoadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}
      {view.status === 'ready' && types.length === 0 && (
        <EmptyState title="No groups open">This course has no lecture, tutorial or lab groups open to {name} this term.</EmptyState>
      )}
      {view.status === 'ready' && sections}
      <div className="row mdl-f">
        <span className="mut bsm-foot">{locked ? '' : 'Each change is saved at once.'}</span>
        <button type="button" className="btn" onClick={onClose} disabled={Boolean(busy)} data-autofocus>
          Close
        </button>
      </div>
    </Modal>
  );
}
