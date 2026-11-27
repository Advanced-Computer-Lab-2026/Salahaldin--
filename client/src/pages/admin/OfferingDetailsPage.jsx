import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Confirm from '../../components/s3/Confirm.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import useFitRows from '../../components/s3/useFitRows.js';
import '../../components/s3/s3.css';
import { offeringsApi } from '../../services/offeringsApi.js';
import { PUBLICATION_EFFECT, SLOT_STYLE, groupLabel, seatsLeftByType, slotLeft, sortSlots, termLabel } from '../../utils/offerings.js';

const slotName = (s) => (s.type === 'Lecture' ? `group ${s.groupNumber} lecture` : `${s.type.toLowerCase()} ${s.groupNumber}`);
const slotWhen = (s) => `${s.day} ${s.startTime}–${s.endTime}`;
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const statusOf = (o) => o?.publicationStatus || 'Unpublished';

function SeatBar({ assigned, max }) {
  const pct = max > 0 ? Math.min(100, Math.round((assigned / max) * 100)) : 0;
  return (
    <>
      <span className="seatbar" role="img" aria-label={`${assigned} of ${max} seats taken`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <span className="seatn">
        {assigned} / {max}
      </span>
    </>
  );
}

export default function OfferingDetailsPage() {
  const { offeringId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const slotsRef = useRef(null);
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notices, setNotices] = useState([]);
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [why, setWhy] = useState({});
  const [foldOpen, setFoldOpen] = useState(false);

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    setNotices(location.state.warnings || []);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setWhy({});
  }, [offeringId]);

  useEffect(() => {
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '' });
    offeringsApi
      .detail(offeringId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetail({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [offeringId, reloadKey]);

  const offering = detail.data;
  const termId = offering?.academicTerm?._id || offering?.academicTerm;
  const listPath = termId ? `/admin/offerings?term=${termId}` : '/admin/offerings';
  const slots = sortSlots(offering?.slots);
  const groups = offering?.eligibleGroups || [];
  const assignedTotal = slots.reduce((sum, slot) => sum + (slot.assignedCount ?? 0), 0);
  const code = offering?.course?.courseCode || 'The offering';

  useFitRows(slotsRef, [slots.length, detail.status]);

  const closeToast = useCallback(() => setToast(''), []);
  const closeConfirm = useCallback(() => {
    setConfirming(null);
    setActionError('');
  }, []);

  const askDeleteSlot = (slot) => {
    if ((slot.assignedCount ?? 0) > 0) {
      setWhy({
        [slot._id]: `Can’t delete ${slotName(slot)}: ${slot.assignedCount} ${slot.assignedCount === 1 ? 'student is' : 'students are'} assigned to it. Move them first.`
      });
      return;
    }
    if (slots.length <= 1) {
      setWhy({ [slot._id]: 'This is the last slot. Delete the whole offering instead.' });
      return;
    }
    setWhy({});
    setActionError('');
    setConfirming({ kind: 'slot', slot });
  };
  const askDeleteOffering = () => {
    if (assignedTotal > 0) {
      setWhy({ bar: `Can’t delete: ${assignedTotal} ${assignedTotal === 1 ? 'seat is' : 'seats are'} taken in ${code}. Move or remove those students first.` });
      return;
    }
    setWhy({});
    setActionError('');
    setConfirming({ kind: 'offering' });
  };
  const askPublish = () => {
    setWhy({});
    setActionError('');
    setConfirming({ kind: 'publish', to: statusOf(offering) === 'Published' ? 'Unpublished' : 'Published' });
  };

  const run = async () => {
    if (!confirming || busy || !offering) return;
    setBusy(true);
    setActionError('');
    try {
      if (confirming.kind === 'offering') {
        await offeringsApi.remove(offering._id);
        navigate(listPath, { replace: true, state: { toast: `${code} was deleted from ${termLabel(offering.academicTerm)}.` } });
        return;
      }
      if (confirming.kind === 'slot') {
        const { slot } = confirming;
        const updated = await offeringsApi.removeSlot(offering._id, slot._id);
        setDetail({ status: 'ready', data: updated, error: '' });
        setConfirming(null);
        setToast(`${capitalize(slotName(slot))} (${slotWhen(slot)}) was deleted from ${code}.`);
        return;
      }
      const to = confirming.to;
      const updated = await offeringsApi.setPublication(offering._id, to);
      setDetail((prev) => ({ ...prev, data: { ...prev.data, ...updated } }));
      setConfirming(null);
      setToast(
        to === 'Published'
          ? `${code} is published. It can now be scheduled.`
          : `${code} is unpublished. It can no longer be scheduled until it is published again.`
      );
    } catch (err) {
      setActionError(`${err.message} Nothing was changed.`);
    } finally {
      setBusy(false);
    }
  };

  const status = statusOf(offering);

  let confirmProps = null;
  if (confirming && offering) {
    if (confirming.kind === 'slot') {
      const s = confirming.slot;
      confirmProps = {
        title: `Delete ${slotName(s)}?`,
        keepLabel: 'Keep it',
        doLabel: 'Delete slot',
        danger: true,
        body: (
          <p>
            {code} · {slotWhen(s)} in {s.room || 'no room'}. No students are assigned to it.
          </p>
        )
      };
    } else if (confirming.kind === 'offering') {
      confirmProps = {
        title: `Delete ${code} for ${termLabel(offering.academicTerm)}?`,
        keepLabel: 'Keep it',
        doLabel: 'Delete offering',
        danger: true,
        body: (
          <>
            <p>
              The offering and its {slots.length} {slots.length === 1 ? 'slot are' : 'slots are'} deleted.
            </p>
            <p className="mut">Anything still using it (schedules, templates, its tutorials) stops the delete; the system checks first.</p>
          </>
        )
      };
    } else {
      const pub = confirming.to === 'Published';
      confirmProps = {
        title: `${pub ? 'Publish' : 'Unpublish'} ${code}?`,
        keepLabel: `Keep it ${pub ? 'unpublished' : 'published'}`,
        doLabel: pub ? 'Publish' : 'Unpublish',
        danger: false,
        body: <p>{PUBLICATION_EFFECT[confirming.to]}</p>
      };
    }
  }

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'OFFERING_DETAILS']}
      backTo={listPath}
      help="Each row is one lecture, tutorial or lab group, with its time, room and seats."
    >
      <div className="s3">
        <PageHead
          title={offering?.course?.courseCode || 'Offering details'}
          chip={offering ? <span className={`chip ${status === 'Published' ? 'green' : 'amber'}`}>{status}</span> : undefined}
          subtitle={offering ? `${offering.course?.courseName || 'Course'} · ${termLabel(offering.academicTerm)}` : undefined}
        />

        {notices.length > 0 && (
          <div className="notice" role="status">
            <i className="ic ic-warn" aria-hidden="true" />
            <span>
              <b>Still to do: </b>
              {notices.join(' ')}
            </span>
            <button type="button" className="btn sm" onClick={() => setNotices([])}>
              Got it
            </button>
          </div>
        )}

        {detail.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <>
                <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
                <button type="button" className="btn" onClick={() => navigate(listPath)}>
                  Back to the offerings
                </button>
              </>
            }
          >
            This offering could not open. {detail.error}
          </S3State>
        )}

        {detail.status === 'loading' && (
          <p className="px" role="status">
            Loading…
          </p>
        )}

        {detail.status === 'ready' && offering && (
          <>
            <section className="win">
              <div className="win-t wt">
                <span className="t">Offering details</span>
              </div>
              <dl className="cd-facts">
                <div>
                  <dt>Course</dt>
                  <dd>
                    {offering.course?._id ? (
                      <Link to={`/admin/courses/${offering.course._id}`}>
                        {code} · {offering.course?.courseName}
                      </Link>
                    ) : (
                      `${code} · ${offering.course?.courseName || ''}`
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Credit hours</dt>
                  <dd>{offering.course?.creditHours ?? '—'}</dd>
                </div>
                <div>
                  <dt>Instructors</dt>
                  <dd>{offering.instructors?.length ? offering.instructors.join(', ') : 'Not set'}</dd>
                </div>
                <div>
                  <dt>Eligible groups</dt>
                  <dd className="cd-chips">
                    {groups.length
                      ? groups.map((g) => (
                          <span key={`${g.major}-${g.semester}`} className="chip">
                            {groupLabel(g)}
                          </span>
                        ))
                      : 'Open to all groups'}
                  </dd>
                </div>
                <div>
                  <dt>Seats left</dt>
                  <dd>{seatsLeftByType(slots)}</dd>
                </div>
                <div>
                  <dt>Students scheduled</dt>
                  <dd>{assignedTotal}</dd>
                </div>
              </dl>
            </section>

            <section className="win">
              <div className="win-t wt">
                <span className="t">Slots</span>
              </div>
              {slots.length > 0 && (
                <div className="cap" aria-live="polite">
                  <span>
                    {slots.length} {slots.length === 1 ? 'slot' : 'slots'}
                  </span>
                </div>
              )}
              {slots.length === 0 ? (
                <S3State title="No slots yet">This offering has no lecture, tutorial or lab slots yet.</S3State>
              ) : (
                <div className="tbl tt sl">
                  <div className="th" role="row">
                    <span>Type</span>
                    <span>Group / number</span>
                    <span>Day</span>
                    <span>Time</span>
                    <span>Room</span>
                    <span>Seats taken</span>
                    <span>Left</span>
                    <span />
                  </div>
                  <div className="tt-body" ref={slotsRef} tabIndex={0} role="region" aria-label="Slots, scrolls">
                    {slots.map((s) => (
                      <div className="tr" key={s._id}>
                        <div className="c-ty">
                          <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`.trim()}>{SLOT_STYLE[s.type]?.tag || s.type}</span>
                        </div>
                        <div className="tt-nm">
                          <b>
                            {s.type} {s.groupNumber ?? ''}
                          </b>
                          <span>
                            {s.type === 'Lecture'
                              ? (s.eligibleGroups || []).map((g) => `${g.major} · S${g.semester}`).join(' · ') || 'Any eligible group'
                              : s.lectureGroup != null
                                ? `Attends group ${s.lectureGroup}`
                                : ''}
                          </span>
                        </div>
                        <div className="tt-dl c-dy">
                          <span className="tt-k">Day</span>
                          {s.day || '—'}
                        </div>
                        <div className="tt-dl c-tm">
                          <span className="tt-k">Time</span>
                          {s.startTime ? `${s.startTime}–${s.endTime}` : '—'}
                        </div>
                        <div className="tt-dl c-rm">
                          <span className="tt-k">Room</span>
                          {s.room || '—'}
                        </div>
                        <div className="tt-dl c-tk2">
                          <span className="tt-k">Seats taken</span>
                          <SeatBar assigned={s.assignedCount ?? 0} max={s.maxCapacity ?? 0} />
                        </div>
                        <div className="tt-dl c-lf">
                          <span className="tt-k">Left</span>
                          {slotLeft(s)}
                        </div>
                        <div className="c-dl">
                          <button
                            type="button"
                            className="btn sm out-dan"
                            onClick={() => askDeleteSlot(s)}
                            aria-label={`Delete ${slotName(s)}, ${slotWhen(s)}`}
                          >
                            <i className="ic ic-x" aria-hidden="true" />
                            Delete…
                          </button>
                        </div>
                        <div className="slot-why">
                          {why[s._id] && (
                            <span className="why bad" role="alert">
                              <i className="ic ic-warn" aria-hidden="true" />
                              {why[s._id]}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <button type="button" className="fold-bar sl-fold" aria-expanded={foldOpen} aria-controls="sl-fold-body" onClick={() => setFoldOpen((v) => !v)}>
                <span className="box" aria-hidden="true">
                  {foldOpen ? '−' : '+'}
                </span>
                When a slot can’t be deleted
              </button>
              <p className="sl-fold-b" id="sl-fold-body" hidden={!foldOpen}>
                A slot can’t be deleted while students are assigned to it or schedules use it, and the last slot goes with the whole offering. A group’s last
                lecture stays while its tutorials, labs or eligible groups need it.
              </p>
            </section>

            <div className="formbar">
              <button type="button" className="btn out-dan" onClick={askDeleteOffering} aria-describedby={why.bar ? 'od-why' : undefined}>
                <i className="ic ic-x" aria-hidden="true" />
                Delete offering…
              </button>
              {why.bar && (
                <span className="why bad" id="od-why" role="alert">
                  <i className="ic ic-warn" aria-hidden="true" />
                  {why.bar}
                </span>
              )}
              <span className="sp" />
              <button type="button" className="btn" onClick={askPublish}>
                {status === 'Published' ? 'Unpublish…' : 'Publish…'}
              </button>
              <button type="button" className="btn pri" onClick={() => navigate(`/admin/offerings/${offering._id}/edit`)}>
                <i className="ic ic-file" aria-hidden="true" />
                Edit offering
              </button>
            </div>
          </>
        )}

        {confirmProps && (
          <Confirm
            title={confirmProps.title}
            keepLabel={confirmProps.keepLabel}
            doLabel={confirmProps.doLabel}
            danger={confirmProps.danger}
            busy={busy}
            error={actionError}
            onKeep={closeConfirm}
            onDo={run}
          >
            {confirmProps.body}
          </Confirm>
        )}

        <Toast message={toast} onClose={closeToast} />
      </div>
    </Shell>
  );
}
