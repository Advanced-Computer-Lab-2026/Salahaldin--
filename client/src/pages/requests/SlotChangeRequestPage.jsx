import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import TicketStrip from '../../components/paper/TicketStrip.jsx';
import Slip from '../../components/paper/Slip.jsx';
import Receipt from '../../components/paper/Receipt.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
<<<<<<< HEAD
import Fold, { CollapseAll } from '../../components/paper/Fold.jsx';
=======
import IdCard, { initialsOf } from '../../components/paper/IdCard.jsx';
import Fold from '../../components/paper/Fold.jsx';
>>>>>>> origin/main
import NextBox, { Empty } from '../../components/paper/NextBox.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { slotChangeReviewApi } from '../../services/requestsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatTime } from '../../utils/formatDate.js';
import { SHORT_DAY, andList, dayMonth } from '../../utils/swap.js';
import { slotName } from '../../utils/slotChange.js';
import './SlotChangeRequestPage.css';

const NOTE_MAX = 1000;
const TONE = { Pending: 'amber', Approved: 'green', Rejected: 'red', Withdrawn: 'plain' };
const STAMP = { Approved: 'g', Rejected: 'r', Withdrawn: 'b' };

const VIEWERS = {
  coordinator: {
    path: ['COORDINATOR', 'REQUESTS_INBOX', 'SLOT_CHANGES', 'REQUEST'],
    back: '/coordinator/inbox/slot-changes',
    advising: (id) => `/coordinator/people/${id}`,
    builder: (id) => `/coordinator/people/${id}/schedule`
  },
  advisor: {
    path: ['ADVISOR', 'PLANS_AND_REQUESTS', 'SLOT_CHANGES', 'REQUEST'],
    back: '/advisor/plans/slot-changes',
    advising: (id) => `/advisor/students/${id}`,
    builder: (id) => `/advisor/students/${id}/schedule`
  }
};

const firstName = (name) =>
  String(name || 'The student')
    .trim()
    .split(/\s+/)[0];
const stamp = (value) => (value ? `${dayMonth(value)}, ${formatTime(value)}` : '');
const shortDay = (day) => SHORT_DAY[day] || day || '';
const sessionText = (s) => `${shortDay(s.day)} ${s.startTime}–${s.endTime}`;
const startText = (s) => (s?.day ? `${shortDay(s.day)} ${s.startTime}` : '');
const groupTitle = (type, n) => `${type || 'Group'} ${n ?? '?'}`;
const roleName = (role) => (/coordinator/i.test(role || '') ? 'Coordinator' : 'Advisor');

function seats(group) {
  const sessions = group.sessions || [];
  if (!sessions.length || group.remainingCapacity == null) return '—';
  const fullest = sessions.reduce((min, s) => (s.remainingCapacity < min.remainingCapacity ? s : min), sessions[0]);
  return `${group.remainingCapacity} of ${fullest.maxCapacity ?? '?'}`;
}

function whyNot(group, first, current) {
  if (group.isFull) return 'No seats left';
  if (group.clashes?.length) return `Clashes with ${group.clashes.length} ${group.clashes.length === 1 ? 'session' : 'sessions'}`;
  if (group.attachedGroups?.length) {
    const held = group.attachedGroups.map((g) => groupTitle(g.type, g.groupNumber));
    return `${first}'s ${andList(held)} ${held.length === 1 ? 'belongs' : 'belong'} to Lecture ${current?.groupNumber ?? '?'}`;
  }
  return '';
}

function decideFailure(err, first, from) {
  const message = cleanMessage(err.message);
  if (err.status === 404) return { where: 'page', title: 'Not found', text: "This request no longer exists or is not one of your students'." };
  if (err.status === 409) {
    if (/already|only a pending/i.test(err.message || '')) {
      return { where: 'reload', title: 'Already decided', text: `${message} The page now shows the decision.` };
    }
    if (/schedule is|under review|ready for student review/i.test(err.message || '')) {
      return { where: 'top', title: `${first}'s schedule is no longer under review`, text: `${message} Nothing was changed.` };
    }
    return {
      where: 'seat',
      title: `Could not move ${first}`,
      text: `${message} Nothing was changed. The groups below are up to date; pick another one or reject.`
    };
  }
  if (err.status === 0 || err.status >= 500) {
    return {
      where: 'modal',
      retry: true,
      title: 'Could not save the decision',
      text: `The server did not respond. Nothing was changed; ${first} is still in ${from}.`
    };
  }
  return { where: 'modal', title: 'Could not save the decision', text: message };
}

export default function SlotChangeRequestPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [cameFromApp] = useState(location.key !== 'default');
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [loadKey, setLoadKey] = useState(0);
  const [alts, setAlts] = useState({ status: 'idle', data: null, error: '' });
  const [altKey, setAltKey] = useState(0);
  const [pick, setPick] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState(null);
  const [alert, setAlert] = useState(null);
  const [toast, setToast] = useState('');
<<<<<<< HEAD
  const [folds, setFolds] = useState({ ask: true, alt: true });
=======
  const [folds, setFolds] = useState({ ask: true, stu: false });
>>>>>>> origin/main
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => (current.status === 'ready' ? current : { status: 'loading', data: null, error: null }));
    slotChangeReviewApi
      .get(id, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [id, loadKey]);

  const data = view.data;
  const pending = data?.status === 'Pending';

  useEffect(() => {
    if (!pending) return undefined;
    const controller = new AbortController();
    setAlts((current) => ({ ...current, status: current.data ? 'refreshing' : 'loading', error: '' }));
    slotChangeReviewApi
      .alternatives(id, { signal: controller.signal })
      .then((next) => setAlts({ status: 'ready', data: next, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setAlts({ status: 'error', data: null, error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [id, pending, altKey]);

  const reload = () => setLoadKey((k) => k + 1);
  const refreshAlts = (announce) => {
    setAltKey((k) => k + 1);
    if (announce) setToast('Seats and clashes updated.');
  };

  if (view.status !== 'ready') {
    const err = view.error;
    const missing = err && (err.status === 400 || err.status === 404);
    return (
      <Shell path={viewer.path} backTo={viewer.back} onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}>
        <PageHead title="Slot-change request" subtitle="An advising student's request to change one lecture, tutorial or lab." />
        {view.status === 'loading' && (
          <section className="win">
            <div className="win-b">
              <p className="px" role="status">
                Loading
                <span className="cur" />
              </p>
            </div>
          </section>
        )}
        {view.status === 'error' && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-8">
              <b className="px">{missing ? 'Not found' : 'Could not load the request'}</b>
              <span>
                {missing
                  ? 'This request does not exist or is not one you can open. Pick one from the list.'
                  : err.status === 0
                    ? 'The server did not respond. Check your connection and try again.'
                    : cleanMessage(err.message)}
              </span>
              <div className="row u-gap-10">
                {!missing && (
                  <button type="button" className="btn sm" onClick={reload}>
                    Try again
                  </button>
                )}
                <Link className="btn sm" to={viewer.back}>
                  Back to the list
                </Link>
              </div>
            </div>
          </div>
        )}
      </Shell>
    );
  }

  const student = data.student;
  const first = firstName(student?.fullName);
  const slot = data.currentSlot;
  const from = slotName(slot);
  const type = slot?.type || 'slot';
  const typeWord = type.toLowerCase();
  const courseCode = data.course?.courseCode || 'this course';
  const altData = alts.data;
  const current = altData?.current;
  const alternatives = Array.isArray(altData?.alternatives) ? altData.alternatives : [];
  const available = altData?.summary?.available ?? alternatives.filter((g) => g.isAvailable).length;
  const picked = alternatives.find((g) => g.groupNumber === pick && g.isAvailable) || null;
  const attached = type === 'Lecture' ? alternatives.find((g) => g.attachedGroups?.length)?.attachedGroups || [] : [];
  const noApprove = alts.status === 'ready' && available === 0;
  const note2 = data.preferenceNote?.trim();
  const response = data.response;
  const replacement = response?.replacementSlot;
  const sent = stamp(data.submittedAt);
  // An advisor only ever opens their own students' requests.
  const isOwnAdvisor = viewer === VIEWERS.advisor;
  const subtitle = [
    student?.fullName || 'Unknown student',
    student?.studentId,
    // The advisor looking at it doesn't need their own name; a coordinator does.
    isOwnAdvisor ? null : data.advisor?.fullName ? `advisor ${data.advisor.fullName}` : 'no advisor',
    sent ? `sent ${sent}` : null
  ]
    .filter(Boolean)
    .join(' · ');

  const pickedText = picked ? `${groupTitle(picked.type, picked.groupNumber)}` : '';
  const pickedWhere = picked?.sessions?.[0] ? `${startText(picked.sessions[0])}${picked.sessions[0].room ? ` · ${picked.sessions[0].room}` : ''}` : '';
  const fromWhere = [startText(slot), slot?.room].filter(Boolean).join(' · ');

  const turn = !pending
    ? data.status === 'Approved'
      ? `Done. ${first} is in ${slotName(replacement)}.`
      : data.status === 'Rejected'
        ? `Done. ${first} keeps ${from}.`
        : `Nothing to do. ${first} withdrew it.`
    : noApprove
      ? 'no group is available, so you can only reject.'
      : picked
        ? `approve the move to ${pickedText}, or reject.`
        : 'pick a new group in the table to approve, or reject.';

  const openConfirm = (kind) => {
    setModalError(null);
    setNote('');
    setConfirm(kind);
  };

  const decide = async () => {
    if (busy || note.length > NOTE_MAX) return;
    const approve = confirm === 'A';
    if (approve && !picked) return;
    setBusy(true);
    setModalError(null);
    const body = approve
      ? { decision: 'Approved', replacementSlotId: picked.sessions[0].slotId, responseNote: note.trim() || undefined }
      : { decision: 'Rejected', responseNote: note.trim() || undefined };
    try {
      await slotChangeReviewApi.decide(id, body);
      setConfirm(null);
      setAlert(null);
      setPick(null);
      setToast(approve ? `Approved. ${first} is now in ${pickedText}.` : `Rejected. ${first} keeps ${from}.`);
      reload();
    } catch (err) {
      const failure = decideFailure(err, first, from);
      if (failure.where === 'modal') {
        setModalError(failure);
      } else {
        setConfirm(null);
        setAlert(failure);
        if (failure.where === 'seat') {
          setPick(null);
          refreshAlts(false);
        }
        if (failure.where === 'reload' || failure.where === 'page') reload();
      }
    } finally {
      setBusy(false);
    }
  };

<<<<<<< HEAD
  const parts = (data.courseSlots || []).map((s) => {
    const isNew = data.status === 'Approved' && replacement && String(s.slotId) === String(replacement.slotId);
    return {
      type: s.type,
      group: groupTitle(s.type, s.groupNumber),
      when: s.day ? sessionText(s) : '',
      room: s.room || '',
      tone: isNew ? 'new' : pending && s.isRequested ? 'ask' : '',
      tag: isNew ? 'New' : pending && s.isRequested ? 'Asked to change' : ''
    };
  });

  const studentLinks = student?.id ? (
    <>
      <Link className="btn" to={viewer.advising(student.id)}>
        Student record →
      </Link>
      <Link className="btn" to={viewer.builder(student.id)}>
        Schedule →
      </Link>
    </>
  ) : null;
=======
  const adv = data.studentAdvising;
  const studentSummary = [
    adv?.major ? `${adv.major}${adv.currentSemester != null ? ` semester ${adv.currentSemester}` : ''}` : null,
    adv?.academicStanding ? String(adv.academicStanding).toLowerCase() : null,
    adv?.advisingReason ? String(adv.advisingReason).toLowerCase() : null
  ]
    .filter((v, i, all) => v && all.indexOf(v) === i)
    .join(' · ');
  const studentFold = (
    <Fold
      title="Student"
      summary={studentSummary}
      open={folds.stu}
      onToggle={() => setFolds((f) => ({ ...f, stu: !f.stu }))}
      right={
        student?.id ? (
          <>
            <Link className="btn sm" to={viewer.advising(student.id)}>
              Student record →
            </Link>
            <Link className="btn sm" to={viewer.builder(student.id)}>
              Schedule builder →
            </Link>
          </>
        ) : null
      }
    >
      <div className="scq-stu">
        {/* Same card as the student record (AdvisingDetailsPage): same rows, same size. */}
        <IdCard
          wide
          name={student?.fullName || 'Unknown student'}
          initials={initialsOf(student?.fullName)}
          role="Student"
          rows={[
            ['ID', student?.studentId || '—'],
            ['Major', [adv?.major || 'No major yet', adv?.currentSemester != null ? `Semester ${adv.currentSemester}` : null].filter(Boolean).join(' · ')],
            ['Standing', adv?.academicStanding === 'Probation' ? 'Probation' : 'Advising student'],
            ['Email', student?.gucEmail || '—'],
            ['Advisor', data.advisor?.fullName ? `${data.advisor.fullName}${isOwnAdvisor ? ' (you)' : ''}` : 'No advisor yet']
          ]}
        />
      </div>
    </Fold>
  );
>>>>>>> origin/main

  const askFold = (
    <Fold
      title={`What ${first} asked`}
      summary={[
        `${courseCode} ${typeWord}`,
        pending ? `leave ${from}, ${startText(slot)}` : `${from}, ${startText(slot)}`,
        pending && note2 ? 'with a note' : null
      ]
        .filter(Boolean)
        .join(' · ')}
      open={folds.ask}
      onToggle={() => setFolds((f) => ({ ...f, ask: !f.ask }))}
    >
      <div className={`scq-top ${parts.length > 0 ? '' : 'one'}`.trim()}>
        <div className="scq-ask">
          {pending || data.status === 'Approved' ? (
            <TicketStrip
              left={{ label: 'Leaves', value: from, sub: fromWhere }}
              right={
                pending
                  ? {
                      label: 'Moves to',
                      value: picked ? pickedText : 'Pick a group',
                      sub: picked ? pickedWhere : 'in the New group table',
                      tone: picked ? '' : 'none'
                    }
                  : { label: 'Moved to', value: slotName(replacement), sub: [startText(replacement), replacement?.room].filter(Boolean).join(' · ') }
              }
            />
          ) : (
            <TicketStrip left={{ label: data.status === 'Rejected' ? 'Stays in' : 'Still in', value: from, sub: fromWhere, tone: 'kept' }} />
          )}
          <Slip head={`${first}'s note · ${dayMonth(data.submittedAt)}`} tone={note2 ? '' : 'plain dim'}>
            {note2 || `${first} sent it without a note.`}
          </Slip>
        </div>
        {parts.length > 0 && <PartCards parts={parts} />}
      </div>
    </Fold>
  );

  // Pending: the request itself, always open, without the course's other parts (the ticket shows the slot).
  const askSection = (
    <>
      <div className="shd">
        <h2>What {first} asked</h2>
      </div>
      <div className="scq-ask">
        <TicketStrip
          left={{ label: 'Leaves', value: from, sub: fromWhere }}
          right={picked ? { label: 'Moves to', value: pickedText, sub: pickedWhere } : { label: 'Moves to', value: '—', tone: 'none' }}
        />
        <Slip head={`${first}'s note · ${dayMonth(data.submittedAt)}`} tone={note2 ? '' : 'plain dim'}>
          {note2 || `${first} sent it without a note.`}
        </Slip>
      </div>
    </>
  );

  return (
    <Shell path={viewer.path} backTo={viewer.back} onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}>
      <PageHead
        title="Slot-change request"
        chip={<span className={`chip ${TONE[data.status] || 'plain'}`}>{data.status}</span>}
        subtitle={subtitle}
        actions={
          pending ? (
            <>
              {studentLinks}
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => openConfirm('R')}>
                Reject…
              </button>
              {!noApprove && (
                <button
                  type="button"
                  className="btn pri"
                  aria-haspopup="dialog"
                  onClick={() => openConfirm('A')}
                  disabled={!picked}
                  aria-describedby={picked ? undefined : 'approve-why'}
                >
                  Approve and move…
                </button>
              )}
            </>
          ) : (
            studentLinks
          )
        }
        box={
          pending && !noApprove && !picked ? (
            <ReasonBox id="approve-why">
              <span>
                <b className="yt">Your turn:</b> {turn}
              </span>
            </ReasonBox>
          ) : (
            <NextBox turn={pending}>{turn}</NextBox>
          )
        }
      />

      {alert && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">{alert.title}</b>
            <span>{alert.text}</span>
          </div>
        </div>
      )}

      {pending ? (
        <>
<<<<<<< HEAD
          <CollapseAll
            anyOpen={folds.ask || folds.alt}
            onToggle={() => {
              const open = !(folds.ask || folds.alt);
              setFolds({ ask: open, alt: open });
            }}
          />
=======
>>>>>>> origin/main
          <section className="win scq-win">
            <div className="sect">{askSection}</div>
            <div className="sect">
<<<<<<< HEAD
              <Fold
                title="New group"
                summary={
                  alts.status === 'ready' || alts.status === 'refreshing'
                    ? alternatives.length
                      ? `${alternatives.length} other ${alternatives.length === 1 ? 'group' : 'groups'} · ${available} available · seats left = the fullest session`
                      : 'No other group'
                    : alts.status === 'error'
                      ? 'Could not load'
                      : 'Loading'
                }
                open={folds.alt}
                onToggle={() => setFolds((f) => ({ ...f, alt: !f.alt }))}
                right={
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => refreshAlts(true)}
                    disabled={alts.status === 'loading' || alts.status === 'refreshing'}
                  >
                    <i className="ic ic-clock" aria-hidden="true" />
                    Refresh
                  </button>
                }
              >
=======
              <div className="shd scq-shd">
                <h2>New group</h2>
                <button type="button" className="btn sm" onClick={() => refreshAlts(true)} disabled={alts.status === 'loading' || alts.status === 'refreshing'}>
                  <i className="ic ic-clock" aria-hidden="true" />
                  Refresh
                </button>
              </div>
>>>>>>> origin/main
                {alts.status === 'loading' && (
                  <p className="px" role="status">
                    Loading
                    <span className="cur" />
                  </p>
                )}
                {alts.status === 'error' && (
                  <div className="alert" role="alert">
                    <i className="ic ic-warn lg" aria-hidden="true" />
                    <div className="col u-gap-8">
                      <b className="px">Could not load the groups</b>
                      <span>{alts.error}</span>
                      <div>
                        <button type="button" className="btn sm" onClick={() => refreshAlts(false)}>
                          Try again
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                {(alts.status === 'ready' || alts.status === 'refreshing') && (
                  <>
                    {attached.length > 0 && (
                      <div className="why scq-why" role="note">
                        <i className="ic ic-warn" aria-hidden="true" />
                        <span>
                          {first}'s {andList(attached.map((g) => groupTitle(g.type, g.groupNumber)))} {attached.length === 1 ? 'belongs' : 'belong'} to Lecture{' '}
                          {current?.groupNumber ?? '?'}, so the lecture can't move alone. Change them first in the schedule builder, or reject.
                        </span>
                      </div>
                    )}
                    {alternatives.length > 0 ? (
                      <div className="tbl scq-tbl" role="radiogroup" aria-label="New group">
                        <div className="th scq-grid" aria-hidden="true">
                          <span />
                          <span>Group</span>
                          <span>Sessions</span>
                          <span className="scq-num" title="Seats left in the fullest session of the group">
                            Seats left
                          </span>
                          <span>Timetable clashes</span>
                          <span>Can move here</span>
                        </div>
                        {alternatives.map((g) => {
                          const on = !g.isCurrent && pick === g.groupNumber && g.isAvailable;
                          // Seats and clashes have their own columns; only other reasons are spelled out.
                          const reason = g.isCurrent || g.isFull || g.clashes?.length ? '' : whyNot(g, first, current);
                          return (
                            <button
                              key={`${g.isCurrent ? 'cur' : 'alt'}-${g.groupNumber}`}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              className={`tr scq-grid scq-opt ${on ? 'on' : ''} ${g.isCurrent ? 'scq-now' : ''}`.trim()}
                              disabled={g.isCurrent || !g.isAvailable}
                              onClick={() => setPick(g.groupNumber)}
                            >
                              <span className="scq-dot" aria-hidden="true" />
                              <span className="nm">{groupTitle(g.type || type, g.groupNumber)}</span>
                              <span>
                                {(g.sessions || []).map((s) => (
                                  <span key={String(s.slotId)} className="scq-ses">
                                    {sessionText(s)}
                                    {s.room ? ` · ${s.room}` : ''}
                                  </span>
                                ))}
                              </span>
                              <span className={`scq-num ${g.isFull ? 'scq-full' : ''}`.trim()}>{seats(g)}</span>
                              <span className={`scq-clc ${g.clashes?.length ? 'scq-clx' : ''}`.trim()}>
                                {g.clashes?.length ? (
                                  g.clashes.map((c, i) => (
                                    <span key={`${c.courseCode}-${c.type}-${c.groupNumber}-${i}`}>
                                      ✕ {[c.courseCode, String(c.type || '').toLowerCase(), c.groupNumber].filter((x) => x != null && x !== '').join(' ')}
                                      <span className="sub">{sessionText(c)}</span>
                                    </span>
                                  ))
                                ) : g.isCurrent ? (
                                  <span className="mut">—</span>
                                ) : (
                                  '✓ No clash'
                                )}
                              </span>
                              <span className="scq-cm">
                                <span className={`chip ${g.isCurrent ? 'blue' : g.isAvailable ? 'green' : 'red'}`}>
                                  {g.isCurrent ? "Student's slot now" : g.isAvailable ? 'Available' : 'Not available'}
                                </span>
                                {reason && <span className="sub">{reason}</span>}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <Empty>
                        No other {typeWord} group of {courseCode} is open to {first}
                        {type !== 'Lecture' && current?.lectureGroup != null ? ` in lecture group ${current.lectureGroup}` : ''}. You can only reject.
                      </Empty>
                    )}
                  </>
                )}
            </div>
          </section>
        </>
      ) : (
        <div className="scq-done">
          <section className="win scq-win">
            <div className="sect">{askFold}</div>
          </section>
          <section className="scq-pane" aria-labelledby="scq-dec">
            <h2 className="scq-ph3" id="scq-dec">
              Decision
            </h2>
            <div className="scq-pb">
              <Receipt
                title="Slot-change decision"
                number={`No. ${String(data.id).slice(-6).toUpperCase()}`}
                rows={[
                  ['Course', `${courseCode} · ${type}`],
                  ['Asked to leave', [from, startText(slot)].filter(Boolean).join(' · ')],
                  data.status === 'Approved'
                    ? ['Moved to', [slotName(replacement), startText(replacement), replacement?.room].filter(Boolean).join(' · ')]
                    : ['Result', data.status === 'Rejected' ? `Stays in ${from}` : 'Withdrawn'],
                  data.status === 'Withdrawn' ? ['Withdrawn on', stamp(data.updatedAt) || '—'] : ['Decided on', stamp(response?.respondedAt) || '—']
                ]}
                signature={
                  data.status === 'Withdrawn'
                    ? { name: student?.fullName || 'The student', role: 'Advising student' }
                    : response?.respondedBy
                      ? { name: response.respondedBy.fullName, role: roleName(response.respondedBy.role) }
                      : null
                }
                stamp={{ tone: STAMP[data.status] || 'b', text: data.status.toUpperCase() }}
              />
              {response?.note && (
                <Slip head="Response note" tone="rep">
                  {response.note}
                </Slip>
              )}
              <span className="mut scq-foot">
                {data.status === 'Approved'
                  ? `${first} was moved and both groups' seats were updated. ${first} got an alert with this decision.`
                  : data.status === 'Rejected'
                    ? `${first} keeps ${from} and got an alert with this decision${response?.note ? ' and the note' : ''}.`
                    : `${first} withdrew it before anyone answered. Nothing to decide.`}
              </span>
            </div>
          </section>
        </div>
      )}

      {confirm && (
        <Modal
          title={confirm === 'A' ? `Move ${first} to ${pickedText}?` : 'Reject this request?'}
          icon={confirm === 'A' ? 'check' : 'warn'}
          onClose={() => setConfirm(null)}
          busy={busy}
        >
          {confirm === 'A' && (
            <TicketStrip left={{ label: 'Leaves', value: from, sub: fromWhere }} right={{ label: 'Moves to', value: pickedText, sub: pickedWhere }} />
          )}
          <WhatHappens
            items={
              confirm === 'A'
                ? [
                    { kind: 'y', text: `${first} moves to ${pickedText}; the ${from} seat is given back, in one step` },
                    { kind: 'd', text: 'Seats and clashes are checked again first' },
                    { kind: 'd', text: `${first}'s schedule stays ready for review until it is processed` }
                  ]
                : [
                    { kind: 'n', text: `${first} stays in ${from}` },
                    { kind: 'd', text: `${first} gets an alert with your decision and your note, if you write one` }
                  ]
            }
            footnote={confirm === 'A' ? `${first} gets an alert with your decision. This can't be undone here.` : "This can't be undone."}
          />
          <div className="field rnote opt">
            <label htmlFor="scq-note">
              Response note<span className="rq">Optional</span>
            </label>
            <textarea
              id="scq-note"
              className="inp area"
              placeholder={`${first} sees it with your decision.`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-describedby="scq-note-n"
            />
            <span className="hint" id="scq-note-n">
              {note.length} / {NOTE_MAX}
            </span>
          </div>
          {modalError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">{modalError.title}</b>
                <span>{modalError.text}</span>
              </div>
            </div>
          )}
          <div className="row mdl-f">
            <button type="button" className="btn" onClick={() => setConfirm(null)} disabled={busy} data-autofocus>
              Go back
            </button>
            <span className="sp" />
            {note.length > NOTE_MAX && (
              <span className="why" id="scq-over">
                <i className="ic ic-warn" aria-hidden="true" />
                The note is over 1,000 characters
              </span>
            )}
            <button
              type="button"
              className={`btn ${confirm === 'A' ? 'pri' : 'dan'}`}
              onClick={decide}
              disabled={busy || note.length > NOTE_MAX}
              aria-describedby={note.length > NOTE_MAX ? 'scq-over' : undefined}
            >
              {busy ? 'Saving…' : modalError?.retry ? 'Try again' : confirm === 'A' ? 'Approve and move' : 'Reject request'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
