import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import Fold from '../../components/paper/Fold.jsx';
import IdCard, { initialsOf } from '../../components/paper/IdCard.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import { useRecordSection } from '../../state/recordSection.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { EDITABLE, normalizeDraft, normalizeHours } from '../../utils/draftSchedule.js';
import { ScheduleChip } from '../../components/RecordHead.jsx';
import { formatDate } from '../../utils/formatDate.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import MandatoryWindow, { useMandatory } from './BuilderMandatory.jsx';
import AdvisingSummary from './AdvisingSummary.jsx';
import './AdvisingDetailsPage.css';

const VIEWERS = {
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'ADVISING_DETAILS'],
    backTo: '/advisor/students'
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'ADVISING_DETAILS'],
    backTo: '/coordinator/people',
    assignTo: (id) => `/coordinator/people/${id}/advisor`
  },
  administrator: {
    path: ['ADMINISTRATOR', 'PEOPLE', 'ADVISING_DETAILS'],
    backTo: '/admin/people',
    showMandatory: false
  }
};

const STATUS_LABEL = { 'Ready for Student Review': 'Ready for review' };

const breakable = (email) =>
  email.split(/(?=[.@])/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));

const CANDIDATE_COLUMNS = [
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

function describeStudentError(error) {
  if (error.status === 404 || error.status === 400) {
    return {
      title: 'Student not found',
      text: 'This student does not exist. Go back and pick a student from the list.',
      canRetry: false
    };
  }
  if (error.status === 403) return { title: 'You cannot open this student', text: cleanMessage(error.message), canRetry: false };
  return { title: 'Could not load this student', text: cleanMessage(error.message), canRetry: true };
}

export default function AdvisingDetailsPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const embedded = Boolean(useRecordSection());
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisor;
  const myId = user?.id ?? user?._id;
  const showMandatory = viewer.showMandatory !== false;

  const [profile, setProfile] = useState({ status: 'loading', data: null, error: null });
  const [profileKey, setProfileKey] = useState(0);
  const [draft, setDraft] = useState({ status: 'loading', data: null });
  const [changeKey, setChangeKey] = useState(0);
  const [allowed, setAllowed] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  useEffect(() => {
    const controller = new AbortController();
    setProfile({ status: 'loading', data: null, error: null });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setProfile({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setProfile({ status: 'error', data: null, error: describeStudentError(err), code: err.status });
      });
    return () => controller.abort();
  }, [studentId, profileKey]);

  useEffect(() => {
    if (!showMandatory) return undefined;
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
  }, [studentId, showMandatory, changeKey]);

  const hasDraft = draft.status === 'ready';
  const termId = draft.data?.termId;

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

  const mandatory = useMandatory(studentId, termId, changeKey, showMandatory && draft.status !== 'loading');

  const student = profile.data;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isReady = profile.status === 'ready' && isAdvising;
  const isMine = roleKey === 'advisor' && Boolean(myId) && student?.assignedAdvisor?.id === myId;
  const isAdvisor = roleKey === 'advisor';
  const first = student?.fullName?.split(' ')[0] || 'the student';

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

  const canEdit = roleKey === 'coordinator' || isMine;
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

  const chip = showMandatory && isReady ? <ScheduleChip status={hasDraft ? draft.data.status : draft.status === 'none' ? 'Not Started' : ''} /> : null;

  const mandatorySummary = mandatory.ready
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
    setToast(message);
  };

  return (
    <Shell
      path={[...viewer.path.slice(0, -1), isReady ? student.fullName : 'STUDENT']}
      backTo={viewer.backTo}
      help={
        isAdvisor
          ? 'A mandatory course can only leave the list when a coordinator approves your removal request.'
          : showMandatory
            ? "Mandatory courses are selected before any other course in this student's schedule."
            : 'The allowance, schedule status and bachelor-project eligibility are calculated by the system.'
      }
    >
      <PageHead title={isReady ? student.fullName : 'Overview'} chip={chip} />
      <RecordTabs studentId={studentId} current="overview" isAdvising student={isReady ? student : null} failedStatus={profile.code}>
        {profile.status === 'loading' && (
          <div className="col details-state" role="status">
            <p className="px details-wait">
              Loading the student
              <span className="cur" />
            </p>
          </div>
        )}

        {profile.status === 'error' && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col details-gap">
              <b className="px">{profile.error.title}</b>
              <span>{profile.error.text}</span>
              {profile.error.canRetry && (
                <div>
                  <button type="button" className="btn sm" onClick={() => setProfileKey((key) => key + 1)}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    Try again
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {profile.status === 'ready' && !isAdvising && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col details-gap">
              <b className="px">Not an advising student</b>
              <span>{student.fullName} is a normal student. Advising details exist for advising students only.</span>
            </div>
          </div>
        )}

        {isReady && (
          <div className="col details-folds">
            {!embedded && (
              <Fold
                id="overview.student"
                level="h2"
                title="Student"
                summary={[
                  student.fullName,
                  [student.major, student.currentSemester].filter((x) => x != null && x !== '').join(' '),
                  Number.isFinite(student.gpa) ? `GPA ${student.gpa.toFixed(2)}` : null
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                <div className="col details-who">
                  <IdCard
                    wide
                    name={student.fullName}
                    initials={initialsOf(student.fullName)}
                    role="Student"
                    rows={[
                      ['ID', student.studentId || '—'],
                      [
                        'Major',
                        [student.major || 'No major yet', student.currentSemester != null ? `Semester ${student.currentSemester}` : null]
                          .filter(Boolean)
                          .join(' · ')
                      ],
                      ['Email', student.gucEmail ? breakable(student.gucEmail) : '—'],
                      ['Advisor', student.assignedAdvisor ? `${student.assignedAdvisor.fullName}${isMine ? ' (you)' : ''}` : 'No advisor yet']
                    ]}
                  />
                  {viewer.assignTo && (
                    <div>
                      <Link className="btn sm" to={viewer.assignTo(student.id)}>
                        <i className="ic ic-user" aria-hidden="true" />
                        {student.assignedAdvisor ? 'Change advisor →' : 'Assign advisor →'}
                      </Link>
                    </div>
                  )}
                </div>
              </Fold>
            )}

            <AdvisingSummary studentId={student.id} firstName={first} mine={isMine} />

            {showMandatory && (
              <Fold
                id="overview.mandatory"
                level="h2"
                title={mandatory.ready && rows.length > 0 ? `Mandatory-course candidates · ${rows.length}` : 'Mandatory-course candidates'}
                summary={mandatorySummary}
                right={
                  mandatory.ready && rows.length > 0 && (isAdvisor || roleKey === 'coordinator') ? (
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
                      columns={CANDIDATE_COLUMNS}
                      rows={rows}
                      getRowKey={(course) => course.key}
                      emptyTitle="No mandatory courses"
                      emptyMessage={`${first} has no failed or unattended course that still has to be passed.`}
                    />
                  )}
                </div>
              </Fold>
            )}
          </div>
        )}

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

        <Toast message={toast} onClose={closeToast} />
      </RecordTabs>
    </Shell>
  );
}
