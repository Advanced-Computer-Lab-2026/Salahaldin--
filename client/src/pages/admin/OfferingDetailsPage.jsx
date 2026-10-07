import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { offeringsApi } from '../../services/offeringsApi.js';
import { SLOT_STYLE, groupLabel, seatsLeftByType, slotLeft, sortSlots, statusChip, termLabel } from '../../utils/offerings.js';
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
export default function OfferingDetailsPage() {
  const { offeringId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');

  // Set by the new offering form (req 22) after a successful create.
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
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

  const offering = detail.data;
  const termId = offering?.academicTerm?._id || offering?.academicTerm;
  // Back returns to this offering's term; the list restores its filters and focuses this row.
  const listPath = termId ? `/admin/offerings?term=${termId}` : '/admin/offerings';
  const slots = sortSlots(offering?.slots);
  const groups = offering?.eligibleGroups || [];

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
            <Link className="btn pri" to={`/admin/offerings/${offering._id}/edit`}>
              <i className="ic ic-file" aria-hidden="true" />
              Edit offering
            </Link>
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
              columns={SLOT_COLUMNS}
              rows={slots}
              getRowKey={(slot) => slot._id}
              emptyTitle="No slots"
              emptyMessage="This offering has no lecture, tutorial or lab slots yet."
            />
          </Window>
        </>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
