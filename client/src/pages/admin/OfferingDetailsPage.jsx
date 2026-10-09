import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { offeringsApi } from '../../services/offeringsApi.js';
import { PUBLICATION_EFFECT, SLOT_STYLE, groupLabel, seatsLeftByType, slotLeft, sortSlots, statusChip, termLabel } from '../../utils/offerings.js';
import './OfferingDetailsPage.css';

const SLOT_COLUMNS = [
  {
    key: 'type',
    header: 'Type',
    width: '96px',
    render: (s) => <span className={`chip plain ${SLOT_STYLE[s.type]?.chip || ''}`}>{SLOT_STYLE[s.type]?.tag || s.type}</span>
  },
  // A lecture is named by its group, a tutorial or lab by its number plus the group it belongs to.
  {
    key: 'group',
    header: 'Group / number',
    width: '150px',
    render: (s) =>
      s.type === 'Lecture' ? (
        <>
          Group {s.groupNumber ?? '—'}
          {s.eligibleGroups?.length > 0 && <span className="sub">{s.eligibleGroups.map((g) => `${g.major} ${g.semester}`).join(' · ')}</span>}
        </>
      ) : (
        <>
          {s.type} {s.groupNumber ?? '—'}
          {s.lectureGroup != null && <span className="sub">group {s.lectureGroup}</span>}
        </>
      )
  },
  { key: 'day', header: 'Day', width: 'minmax(0,1fr)', render: (s) => s.day || '—' },
  { key: 'time', header: 'Time', width: '128px', render: (s) => (s.startTime ? `${s.startTime}–${s.endTime}` : '—') },
  { key: 'room', header: 'Room', width: 'minmax(0,0.8fr)', render: (s) => s.room || '—' },
  {
    key: 'seats',
    header: 'Seats taken',
    width: 'minmax(0,1.2fr)',
    render: (s) => <SeatBar assigned={s.assignedCount ?? 0} max={s.maxCapacity ?? 0} />
  },
  { key: 'left', header: 'Left', width: '72px', render: (s) => slotLeft(s) }
];

// "group 2 lecture", "tutorial 23": lectures are named by their group, tutorials and labs by their number.
const slotName = (s) => (s.type === 'Lecture' ? `group ${s.groupNumber} lecture` : `${s.type.toLowerCase()} ${s.groupNumber}`);
const slotWhen = (s) => `${s.day} ${s.startTime}–${s.endTime}`;
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// Why a slot can't be deleted, as far as the page can tell (the server also checks schedules, templates and
// the group links), or '' when it can be tried.
function slotDeleteBlock(slot, slotCount) {
  if ((slot.assignedCount ?? 0) > 0) return `${slot.assignedCount} student(s) are assigned to this session. Move them first.`;
  if (slotCount <= 1) return "An offering keeps at least one session. Delete the whole offering instead.";
  return '';
}

function SeatBar({ assigned, max }) {
  const percent = max > 0 ? Math.min(100, Math.round((assigned / max) * 100)) : 0;
  // Amber once a slot is 80% full, red when it is full (THEME.md 7.12 .bar.w / .bar.d).
  const tone = percent >= 100 ? 'd' : percent >= 80 ? 'w' : '';
  return (
    <span className="col od-seats">
      <span className={`bar ${tone}`.trim()} role="img" aria-label={`${assigned} of ${max} seats taken`}>
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="sub">
        {assigned} / {max}
      </span>
    </span>
  );
}

function ErrorAlert({ title, message, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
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

// Admin offering details page (/admin/offerings/:offeringId). req 23: one offering with all its slots.
// req 25: Edit offering. req 26: delete the offering or one of its slots, after a confirmation.
// req 27: publish or unpublish the offering, after a confirmation.
export default function OfferingDetailsPage() {
  const { offeringId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  // What the admin still has to do after an edit (req 25), e.g. assign a group's students again (req 30).
  const [notices, setNotices] = useState([]);
  // req 26: what the confirmation popup is about: { kind: 'offering' } or { kind: 'slot', slot }.
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  // req 27: the publish / unpublish confirmation: the status to set, or null.
  const [publishTo, setPublishTo] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');

  // Set by the new offering form (req 22) or the edit form (req 25) after a successful save.
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    setNotices(location.state.warnings || []);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  // A new page starts at the top.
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

  // req 26: delete the whole offering, or one slot. A refusal (409) stays in the popup; nothing changes.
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

  // req 27: publish or unpublish this offering. A refusal (409) stays in the popup; nothing changes.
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
  // Back returns to this offering's term; the list restores its filters and focuses this row.
  const listPath = termId ? `/admin/offerings?term=${termId}` : '/admin/offerings';
  const slots = sortSlots(offering?.slots);
  const groups = offering?.eligibleGroups || [];
  const assignedTotal = slots.reduce((sum, slot) => sum + (slot.assignedCount ?? 0), 0);
  // The slots table with a Delete button per session (req 26).
  const slotColumns = [
    ...SLOT_COLUMNS,
    {
      key: 'actions',
      header: '',
      width: '104px',
      render: (slot) => {
        const block = slotDeleteBlock(slot, slots.length);
        return (
          <button
            type="button"
            className="btn sm dan"
            onClick={() => askDelete({ kind: 'slot', slot })}
            disabled={Boolean(block)}
            title={block || undefined}
            aria-label={block ? `Can't delete ${slotName(slot)}: ${block}` : `Delete ${slotName(slot)}, ${slotWhen(slot)}`}
          >
            <i className="ic ic-x" aria-hidden="true" />
            Delete
          </button>
        );
      }
    }
  ];

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS', 'OFFERING_DETAILS']}
      backTo={listPath}
      tip="Each row is one lecture, tutorial or lab group, with its time, room and seats."
      keybar={[
        { label: 'TERM', value: termLabel(offering?.academicTerm) },
        { label: 'SLOTS', value: offering ? `${slots.length}` : '–' },
        { label: 'SEATS LEFT', value: offering ? seatsLeftByType(slots) : '–' }
      ]}
    >
      <PageHead
        actions={
          offering && (
            <div className="row wrap">
              {offering.publicationStatus === 'Published' ? (
                <button type="button" className="btn" onClick={() => setPublishTo('Unpublished')}>
                  <i className="ic ic-lock" aria-hidden="true" />
                  Unpublish
                </button>
              ) : (
                <button type="button" className="btn" onClick={() => setPublishTo('Published')}>
                  <i className="ic ic-check" aria-hidden="true" />
                  Publish
                </button>
              )}
              <button type="button" className="btn dan" onClick={() => askDelete({ kind: 'offering' })}>
                <i className="ic ic-x" aria-hidden="true" />
                Delete offering
              </button>
              <Link className="btn pri" to={`/admin/offerings/${offering._id}/edit`}>
                <i className="ic ic-file" aria-hidden="true" />
                Edit offering
              </Link>
            </div>
          )
        }
        title={offering?.course?.courseCode || 'Offering details'}
        subtitle={
          offering
            ? `${offering.course?.courseName || 'Course'} · ${termLabel(offering.academicTerm)}`
            : detail.status === 'error'
              ? 'This offering could not be opened.'
              : 'Loading the offering…'
        }
      />

      {notices.length > 0 && (
        <div className="alert warn" role="status">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">Still to do</b>
            {notices.map((text) => (
              <span key={text}>{text}</span>
            ))}
          </div>
          <button type="button" className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => setNotices([])} aria-label="Dismiss these notes">
            <i className="ic ic-x" aria-hidden="true" />
          </button>
        </div>
      )}

      {detail.status === 'error' && (
        <div className="col" style={{ gap: 16 }}>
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
        <Window title="Offering details" icon="book">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {detail.status === 'ready' && (
        <>
          <Window title="Offering details" icon="book">
            <div className="col" style={{ gap: 16 }}>
              <div className="row wrap" style={{ gap: 12 }}>
                <h2 className="h2">{offering.course?.courseCode || 'Course'}</h2>
                <span className={statusChip(offering.publicationStatus)}>{offering.publicationStatus || 'Unpublished'}</span>
              </div>

              <dl className="dl">
                <dt>Course</dt>
                <dd>{offering.course?.courseName || '—'}</dd>
                <dt>Term</dt>
                <dd>{termLabel(offering.academicTerm)}</dd>
                <dt>Credit hours</dt>
                <dd>{offering.course?.creditHours != null ? `${offering.course.creditHours} credit hours` : '—'}</dd>
                <dt>Instructors</dt>
                <dd>{offering.instructors?.length ? offering.instructors.join(', ') : 'Not set'}</dd>
                <dt>Eligible groups</dt>
                <dd>
                  {groups.length ? (
                    <span className="row wrap" style={{ gap: 8 }}>
                      {groups.map((group) => (
                        <span key={`${group.major}-${group.semester}`} className="tag">
                          {groupLabel(group)}
                        </span>
                      ))}
                    </span>
                  ) : (
                    'Open to all groups'
                  )}
                </dd>
                <dt>Seats left</dt>
                <dd>{seatsLeftByType(slots)}</dd>
              </dl>
            </div>
          </Window>

          <Window title={`Slots (${slots.length})`} icon="cal" bodyClassName="win-b col">
            <div className="row wrap" aria-label="Slot type legend" style={{ gap: 8 }}>
              <span className="chip blue">LEC · Lecture</span>
              <span className="chip amber">TUT · Tutorial</span>
              <span className="chip green">LAB · Lab session</span>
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
            <span className="help">
              A session can't be deleted while students are assigned to it or schedules use it, and the last session goes with the whole
              offering. A group's last lecture stays while its tutorials, labs or eligible groups need it.
            </span>
          </Window>
        </>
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
              <div className="col" style={{ gap: 6 }}>
                <b className="px">Students are assigned</b>
                <span>
                  {assignedTotal} seat(s) in this offering are taken. Move or remove those students first; then the offering can be deleted.
                </span>
              </div>
            </div>
          ) : (
            <div className="alert warn">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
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
              <div className="col" style={{ gap: 6 }}>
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
            <button
              type="button"
              className="btn dan"
              onClick={confirmDelete}
              disabled={deleting || (confirming.kind === 'offering' && assignedTotal > 0)}
            >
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
            <div className="col" style={{ gap: 6 }}>
              <b className="px">What happens</b>
              <span>{PUBLICATION_EFFECT[publishTo]}</span>
            </div>
          </div>
          {publishError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 6 }}>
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
