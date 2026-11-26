import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { offeringsApi } from '../../services/offeringsApi.js';
import { PUBLICATION_EFFECT, groupLabel, seatsLeftByType, slotLeft, sortSlots, statusChip, termLabel } from '../../utils/offerings.js';
import './OfferingDetailsPage.css';

const PERIOD = { '08:15': '1st', '08:30': '1st', '10:00': '2nd', '11:45': '3rd', '13:45': '4th', '15:45': '5th' };
const DAY3 = (day) => String(day || '').slice(0, 3);
const groupTag = (s) =>
  s.type === 'Lecture' ? `L-${s.groupNumber}` : s.type === 'Tutorial' ? `T-${String(s.groupNumber).padStart(2, '0')}` : String(s.groupNumber).padStart(2, '0');
const dayTime = (s) => {
  const period = PERIOD[s.startTime];
  const base = `${DAY3(s.day)}${period ? ` ${period}` : ''}`;
  return s.type === 'Lecture' || !period ? `${base} · ${s.startTime}–${s.endTime}` : base;
};

const SLOT_COLUMNS = [
  { key: 'type', header: 'Type', width: '100px', render: (s) => s.type },
  {
    key: 'group',
    header: 'Group',
    width: 'minmax(0,0.8fr)',
    render: (s) => (
      <>
        <span className="nm">{groupTag(s)}</span>
        {s.type === 'Lecture' && s.eligibleGroups?.length > 0 && (
          <span className="sub">{s.eligibleGroups.map((g) => `${g.major} ${g.semester}`).join(', ')}</span>
        )}
        {s.type !== 'Lecture' && s.lectureGroup != null && <span className="sub">with L-{s.lectureGroup}</span>}
      </>
    )
  },
  { key: 'when', header: 'Day · time', width: 'minmax(0,1.2fr)', render: (s) => (s.day ? dayTime(s) : '—') },
  { key: 'room', header: 'Room', width: 'minmax(0,0.7fr)', render: (s) => s.room || '—' },
  { key: 'seats', header: 'Seats taken', width: 'minmax(0,1.2fr)', render: (s) => <SeatBar assigned={s.assignedCount ?? 0} max={s.maxCapacity ?? 0} /> },
  {
    key: 'left',
    header: 'Left',
    width: '64px',
    align: 'right',
    render: (s) => <span className={slotLeft(s) <= 2 ? 'od-low' : undefined}>{slotLeft(s)}</span>
  }
];

const slotName = (s) => (s.type === 'Lecture' ? `group ${s.groupNumber} lecture` : `${s.type.toLowerCase()} ${s.groupNumber}`);
const slotWhen = (s) => `${s.day} ${s.startTime}–${s.endTime}`;
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function slotDeleteBlock(slot, slotCount) {
  if ((slot.assignedCount ?? 0) > 0) return `${slot.assignedCount} student(s) are assigned to this session. Move them first.`;
  if (slotCount <= 1) return 'An offering keeps at least one session. Delete the whole offering instead.';
  return '';
}

function SeatBar({ assigned, max }) {
  const percent = max > 0 ? Math.min(100, Math.round((assigned / max) * 100)) : 0;
  const tone = percent >= 100 ? 'd' : percent >= 80 ? 'w' : '';
  return (
    <span className="col od-seats">
      <span className={`bar ${tone}`.trim()} role="img" aria-label={`${assigned} of ${max} seats taken`}>
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="sub">
        {assigned} of {max}
      </span>
    </span>
  );
}

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{title}</b>
        <span>{message}</span>
        {onRetry && (
          <div>
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function OfferingDetailsPage() {
  const { offeringId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notices, setNotices] = useState([]);
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [publishTo, setPublishTo] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    setNotices(location.state.warnings || []);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    window.scrollTo(0, 0);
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

  const closeToast = useCallback(() => setToast(''), []);

  const askDelete = (target) => {
    setDeleteError('');
    setConfirming(target);
  };
  const closeConfirm = useCallback(() => {
    setConfirming(null);
    setDeleteError('');
  }, []);

  const confirmDelete = async () => {
    if (!confirming || deleting || !detail.data) return;
    const current = detail.data;
    const code = current.course?.courseCode || 'The offering';
    setDeleting(true);
    setDeleteError('');
    try {
      if (confirming.kind === 'offering') {
        await offeringsApi.remove(current._id);
        navigate(listPath, { replace: true, state: { toast: `${code} was deleted from ${termLabel(current.academicTerm)}.` } });
        return;
      }
      const { slot } = confirming;
      const updated = await offeringsApi.removeSlot(current._id, slot._id);
      setDetail({ status: 'ready', data: updated, error: '' });
      setConfirming(null);
      setToast(`${capitalize(slotName(slot))} (${slotWhen(slot)}) was deleted from ${code}.`);
    } catch (err) {
      setDeleteError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const closePublish = useCallback(() => {
    setPublishTo(null);
    setPublishError('');
  }, []);

  const confirmPublish = async () => {
    if (!publishTo || publishing || !detail.data) return;
    const code = detail.data.course?.courseCode || 'The offering';
    setPublishing(true);
    setPublishError('');
    try {
      const updated = await offeringsApi.setPublication(detail.data._id, publishTo);
      setDetail((prev) => ({ ...prev, data: { ...prev.data, ...updated } }));
      setPublishTo(null);
      setToast(
        publishTo === 'Published'
          ? `${code} is published. It can now be scheduled.`
          : `${code} is unpublished. It can no longer be scheduled until it is published again.`
      );
    } catch (err) {
      setPublishError(err.message);
    } finally {
      setPublishing(false);
    }
  };

  const offering = detail.data;
  const termId = offering?.academicTerm?._id || offering?.academicTerm;
  const listPath = termId ? `/admin/offerings?term=${termId}` : '/admin/offerings';
  const slots = sortSlots(offering?.slots);
  const groups = offering?.eligibleGroups || [];
  const assignedTotal = slots.reduce((sum, slot) => sum + (slot.assignedCount ?? 0), 0);
  const slotColumns = [
    ...SLOT_COLUMNS,
    {
      key: 'actions',
      header: '',
      width: '110px',
      render: (slot) => {
        const block = slotDeleteBlock(slot, slots.length);
        return (
          <button
            type="button"
            className="btn sm out-dan"
            onClick={() => askDelete({ kind: 'slot', slot })}
            disabled={Boolean(block)}
            title={block || undefined}
            aria-label={block ? `Can't delete ${slotName(slot)}: ${block}` : `Delete ${slotName(slot)}, ${slotWhen(slot)}`}
          >
            Delete…
          </button>
        );
      }
    }
  ];

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'OFFERING_DETAILS']}
      backTo={listPath}
      help="Each row is one lecture, tutorial or lab group, with its time, room and seats."
    >
      <PageHead
        title={offering?.course?.courseCode || 'Offering details'}
        chip={offering && <span className={statusChip(offering.publicationStatus)}>{offering.publicationStatus || 'Unpublished'}</span>}
        actions={
          offering && (
            <>
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => askDelete({ kind: 'offering' })} disabled={assignedTotal > 0}>
                Delete…
              </button>
              {offering.publicationStatus === 'Published' ? (
                <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setPublishTo('Unpublished')} disabled={assignedTotal > 0}>
                  Unpublish…
                </button>
              ) : (
                <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setPublishTo('Published')}>
                  Publish…
                </button>
              )}
              <Link className="btn pri" to={`/admin/offerings/${offering._id}/edit`}>
                Edit offering →
              </Link>
            </>
          )
        }
        subtitle={
          offering
            ? [
                offering.course?.courseName || 'Course',
                termLabel(offering.academicTerm),
                offering.course?.creditHours != null ? `${offering.course.creditHours} credit hours` : null,
                offering.instructors?.length ? offering.instructors.join(', ') : 'No instructors yet',
                groups.length ? groups.map(groupLabel).join(', ') : 'Open to all groups'
              ]
                .filter(Boolean)
                .join(' · ')
            : detail.status === 'error'
              ? 'This offering could not be opened.'
              : 'Loading the offering…'
        }
        box={
          offering &&
          assignedTotal > 0 && (
            <span className="why">
              <i className="ic ic-warn" aria-hidden="true" />
              {`Can’t be ${offering.publicationStatus === 'Published' ? 'unpublished or ' : ''}deleted: ${assignedTotal} ${assignedTotal === 1 ? 'student is' : 'students are'} scheduled in it.`}
            </span>
          )
        }
      />

      {notices.length > 0 && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">Still to do</b>
            {notices.map((text) => (
              <span key={text}>{text}</span>
            ))}
          </div>
          <button type="button" className="btn sm u-ml-auto" onClick={() => setNotices([])} aria-label="Dismiss these notes">
            <i className="ic ic-x" aria-hidden="true" />
          </button>
        </div>
      )}

      {detail.status === 'error' && (
        <div className="col u-gap-16">
          <ErrorAlert title="Could not open this offering" message={detail.error} onRetry={() => setReloadKey((k) => k + 1)} />
          <div>
            <Link className="btn" to={listPath}>
              <i className="ic ic-left" aria-hidden="true" />
              Back to the offerings
            </Link>
          </div>
        </div>
      )}

      {detail.status === 'loading' && (
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      )}

      {detail.status === 'ready' && (
        <section className="win" aria-label={`Slots of ${offering.course?.courseCode || 'this offering'}`}>
          <div className="rescap od-cap">
            <b>Slots · {slots.length}</b>
            <span>Seats left overall: {seatsLeftByType(slots)}</span>
          </div>
          <DataTable
            label={`Slots of ${offering.course?.courseCode || 'this offering'}`}
            className="od-slots"
            columns={slotColumns}
            rows={slots}
            getRowKey={(slot) => slot._id}
            emptyTitle="No slots"
            emptyMessage="This offering has no lecture, tutorial or lab slots yet."
          />
        </section>
      )}

      {confirming && offering && (
        <Modal title={confirming.kind === 'offering' ? 'Delete offering?' : 'Delete session?'} icon="warn" onClose={closeConfirm} busy={deleting}>
          <dl className="dl">
            <dt>Course</dt>
            <dd>
              {offering.course?.courseCode} · {offering.course?.courseName}
            </dd>
            <dt>Term</dt>
            <dd>{termLabel(offering.academicTerm)}</dd>
            {confirming.kind === 'offering' ? (
              <>
                <dt>Sessions</dt>
                <dd>{slots.length}</dd>
              </>
            ) : (
              <>
                <dt>Session</dt>
                <dd>{capitalize(slotName(confirming.slot))}</dd>
                <dt>When</dt>
                <dd>
                  {slotWhen(confirming.slot)} · {confirming.slot.room}
                </dd>
              </>
            )}
          </dl>
          {confirming.kind === 'offering' && assignedTotal > 0 ? (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Students are assigned</b>
                <span>{assignedTotal} seat(s) in this offering are taken. Move or remove those students first; then the offering can be deleted.</span>
              </div>
            </div>
          ) : (
            <div className="alert warn">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">What happens</b>
                <span>
                  {confirming.kind === 'offering'
                    ? `${offering.course?.courseCode} will no longer be offered in ${termLabel(offering.academicTerm)}, with ${slots.length === 1 ? 'its only session' : `all ${slots.length} of its sessions`}. This cannot be undone.`
                    : `This session is removed from ${offering.course?.courseCode}. This cannot be undone.`}
                </span>
                <span>Anything still using it (schedules, templates, its group's tutorials) stops the delete. The system checks this first.</span>
              </div>
            </div>
          )}
          {deleteError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Could not delete</b>
                <span className="od-break">{deleteError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row wrap od-actions">
            <button type="button" className="btn" onClick={closeConfirm} disabled={deleting} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn dan" onClick={confirmDelete} disabled={deleting || (confirming.kind === 'offering' && assignedTotal > 0)}>
              <i className="ic ic-x" aria-hidden="true" />
              {deleting ? 'Deleting…' : confirming.kind === 'offering' ? 'Delete offering' : 'Delete session'}
            </button>
          </div>
        </Modal>
      )}

      {publishTo && offering && (
        <Modal title={publishTo === 'Published' ? 'Publish offering?' : 'Unpublish offering?'} icon="warn" onClose={closePublish} busy={publishing}>
          <dl className="dl">
            <dt>Course</dt>
            <dd>
              {offering.course?.courseCode} · {offering.course?.courseName}
            </dd>
            <dt>Term</dt>
            <dd>{termLabel(offering.academicTerm)}</dd>
          </dl>
          <div className={`alert ${publishTo === 'Published' ? 'info' : 'warn'}`}>
            <i className={`ic ic-${publishTo === 'Published' ? 'check' : 'warn'} lg`} aria-hidden="true" />
            <div className="col u-gap-6">
              <b className="px">What happens</b>
              <span>{PUBLICATION_EFFECT[publishTo]}</span>
            </div>
          </div>
          {publishError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">{publishTo === 'Published' ? 'Could not publish' : 'Could not unpublish'}</b>
                <span className="od-break">{publishError}</span>
                <span>Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row wrap od-actions">
            <button type="button" className="btn" onClick={closePublish} disabled={publishing} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={confirmPublish} disabled={publishing}>
              <i className={`ic ic-${publishTo === 'Published' ? 'check' : 'lock'}`} aria-hidden="true" />
              {publishing ? 'Saving…' : publishTo === 'Published' ? 'Publish' : 'Unpublish'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
