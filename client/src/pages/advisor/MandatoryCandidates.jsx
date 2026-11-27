import { useEffect, useMemo, useState } from 'react';
import DataTable from '../../components/ui/DataTable.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import Fold from '../../components/paper/Fold.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { EDITABLE, normalizeDraft, normalizeHours } from '../../utils/draftSchedule.js';
import { formatDate } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import MandatoryWindow, { useMandatory } from './BuilderMandatory.jsx';
import './AdvisingDetailsPage.css';

const STATUS_LABEL = { 'Ready for Student Review': 'Ready for review' };

const COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1fr)',
    render: (course) => (
      <>
        <span className="nm">{course.code}</span>
        <span className="sub">{course.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '90px', phone: 'line', phonePrefix: 'hours', render: (course) => course.hours ?? '—' },
  {
    key: 'reasons',
    header: "Why it's mandatory",
    width: '250px',
    render: (course) => (
      <span className="col details-why">
        <span className="row details-reasons">
          {course.reasons.map((reason) => (
            <span key={reason.text} className={`chip ${reason.tone}`}>
              {reason.text}
            </span>
          ))}
        </span>
        {course.pending && (
          <>
            <span className="chip plain amber">Removal pending</span>
            {course.pendingOn && <span className="sub mut">Requested {formatDate(course.pendingOn)}</span>}
          </>
        )}
      </span>
    )
  },
  {
    key: 'draft',
    header: 'In the draft',
    width: '150px',
    phone: 'line',
    phonePrefix: 'in the draft:',
    render: (course) => (course.inDraft ? 'Yes' : <span className="details-no">Not yet</span>)
  }
];

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export default function MandatoryCandidates({ studentId, first, canEdit, canPick, onStatus, onSaved }) {
  const [draft, setDraft] = useState({ status: 'loading', data: null });
  const [changeKey, setChangeKey] = useState(0);
  const [allowed, setAllowed] = useState(null);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    draftSchedulesApi
      .get(studentId, undefined, { signal: controller.signal })
      .then((data) => {
        const next = normalizeDraft(data);
        setDraft({ status: next.status === 'Not Started' ? 'none' : 'ready', data: next });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setDraft({ status: err.status === 404 ? 'none' : 'error', data: null });
      });
    return () => controller.abort();
  }, [studentId, changeKey]);

  const hasDraft = draft.status === 'ready';
  const termId = draft.data?.termId;

  useEffect(() => {
    if (onStatus) onStatus(hasDraft ? draft.data.status : draft.status === 'none' ? 'Not Started' : '');
  }, [onStatus, hasDraft, draft]);

  useEffect(() => {
    if (!hasDraft) return undefined;
    const controller = new AbortController();
    draftSchedulesApi
      .creditHours(studentId, termId || undefined, { signal: controller.signal })
      .then((data) => {
        const hours = normalizeHours(data);
        setAllowed(hours.allowed + hours.extra);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [studentId, termId, hasDraft, changeKey]);

  const mandatory = useMandatory(studentId, termId, changeKey, draft.status !== 'loading');

  const inDraft = useMemo(
    () => new Set(hasDraft ? draft.data.courses.filter((course) => course.mandatory).map((course) => course.id) : []),
    [hasDraft, draft.data]
  );
  const rows = useMemo(
    () =>
      mandatory.candidates.map((course) => ({
        ...course,
        inDraft: inDraft.has(course.id),
        pending: course.id in mandatory.pending,
        pendingOn: mandatory.pending[course.id] || null
      })),
    [mandatory.candidates, mandatory.pending, inDraft]
  );
  const inCount = rows.filter((course) => course.inDraft).length;
  const pendingCount = rows.filter((course) => course.pending).length;

  const editable = hasDraft && EDITABLE.includes(draft.data.status);
  const chooseWhy = !canEdit
    ? `Only ${first}'s assigned advisor can choose the mandatory courses.`
    : draft.status === 'loading'
      ? ''
      : !hasDraft
        ? `Open ${first}'s draft on the Schedule tab first.`
        : !editable
          ? `${first}'s draft is ${String(STATUS_LABEL[draft.data.status] || draft.data.status).toLowerCase()}, so it can't be changed now.`
          : '';
  const canChoose = canEdit && editable && mandatory.ready && rows.length > 0;

  const summary = mandatory.ready
    ? rows.length === 0
      ? 'None'
      : [
          plural(rows.length, 'candidate', 'candidates'),
          hasDraft ? `${inCount} in the draft` : 'no draft yet',
          pendingCount > 0 ? plural(pendingCount, 'removal request pending', 'removal requests pending') : null
        ]
          .filter(Boolean)
          .join(' · ')
    : mandatory.status === 'error'
      ? 'Not loaded'
      : 'Loading…';

  const chosen = (next, message) => {
    setChoosing(false);
    setDraft({ status: 'ready', data: next });
    setChangeKey((key) => key + 1);
    if (onSaved) onSaved(message);
  };

  return (
    <>
      <Fold
        id="overview.mandatory"
        level="h2"
        title={mandatory.ready && rows.length > 0 ? `Mandatory-course candidates · ${rows.length}` : 'Mandatory-course candidates'}
        summary={summary}
        right={
          mandatory.ready && rows.length > 0 && canPick ? (
            <span className="row details-acts">
              {!canChoose && chooseWhy && <ReasonBox id="choose-why">{chooseWhy}</ReasonBox>}
              <button
                type="button"
                className="btn sm"
                disabled={!canChoose}
                aria-describedby={!canChoose && chooseWhy ? 'choose-why' : undefined}
                aria-haspopup="dialog"
                onClick={() => setChoosing(true)}
              >
                Choose mandatory courses…
              </button>
            </span>
          ) : undefined
        }
      >
        <div className="col details-mandatory">
          {(mandatory.status === 'loading' || draft.status === 'loading') && (
            <p className="px details-wait" role="status">
              Loading mandatory courses
              <span className="cur" />
            </p>
          )}

          {mandatory.status === 'error' && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col details-gap">
                <b className="px">Could not load the mandatory courses</b>
                <span>{cleanMessage(mandatory.error)} The student's details above are still correct.</span>
                <div>
                  <button type="button" className="btn sm" onClick={mandatory.retry}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    Try again
                  </button>
                </div>
              </div>
            </div>
          )}

          {mandatory.ready && (
            <DataTable
              label="Mandatory-course candidates"
              className="details-table"
              columns={COLUMNS}
              rows={rows}
              getRowKey={(course) => course.key}
              emptyTitle="No mandatory courses"
              emptyMessage={`${first} has no failed or unattended course that still has to be passed.`}
            />
          )}
        </div>
      </Fold>

      {choosing && hasDraft && (
        <MandatoryWindow
          studentId={studentId}
          draft={draft.data}
          mandatory={mandatory}
          allowed={allowed}
          name={first}
          canChange={canChoose}
          onClose={() => setChoosing(false)}
          onChanged={chosen}
        />
      )}
    </>
  );
}
