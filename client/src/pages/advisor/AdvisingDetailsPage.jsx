<<<<<<< HEAD
import { Fragment, useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Fold from '../../components/paper/Fold.jsx';
=======
import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
>>>>>>> origin/main
import IdCard, { initialsOf } from '../../components/paper/IdCard.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import { useRecordSection } from '../../state/recordSection.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { studentsApi } from '../../services/studentsApi.js';
<<<<<<< HEAD
import { ScheduleChip } from '../../components/RecordHead.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import MandatoryCandidates from './MandatoryCandidates.jsx';
=======
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { normalizeDraft } from '../../utils/draftSchedule.js';
import { ScheduleChip } from '../../components/RecordHead.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
>>>>>>> origin/main
import AdvisingSummary from './AdvisingSummary.jsx';
import './AdvisingDetailsPage.css';

const VIEWERS = {
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'ADVISING_DETAILS'],
    backTo: '/advisor/students'
  },
  administrator: {
    path: ['ADMINISTRATOR', 'PEOPLE', 'ADVISING_DETAILS'],
    backTo: '/admin/people',
    showMandatory: false
  }
};

const breakable = (email) =>
  email.split(/(?=[.@])/).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ));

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
<<<<<<< HEAD
  const [scheduleStatus, setScheduleStatus] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
=======
  const [draft, setDraft] = useState({ status: 'loading', data: null });
>>>>>>> origin/main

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

<<<<<<< HEAD
=======
  // The draft only feeds the schedule-status chip in the header. Its mandatory courses are chosen on the Schedule tab.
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
  }, [studentId, showMandatory]);

  const hasDraft = draft.status === 'ready';
>>>>>>> origin/main
  const student = profile.data;
  const isAdvising = student?.role === 'AdvisingStudent';
  const isReady = profile.status === 'ready' && isAdvising;
  const isMine = roleKey === 'advisor' && Boolean(myId) && student?.assignedAdvisor?.id === myId;
  const first = student?.fullName?.split(' ')[0] || 'the student';

<<<<<<< HEAD
  const chip = showMandatory && isReady ? <ScheduleChip status={scheduleStatus} /> : null;
=======
  const chip = showMandatory && isReady ? <ScheduleChip status={hasDraft ? draft.data.status : draft.status === 'none' ? 'Not Started' : ''} /> : null;
>>>>>>> origin/main

  return (
    <Shell
      path={[...viewer.path.slice(0, -1), isReady ? student.fullName : 'STUDENT']}
      backTo={viewer.backTo}
      help="The allowance, schedule status and bachelor-project eligibility are calculated by the system."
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
<<<<<<< HEAD
            <div className={embedded ? 'details-top one' : 'details-top'}>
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
                  </div>
                </Fold>
              )}

              <AdvisingSummary studentId={student.id} firstName={first} mine={isMine} />
            </div>

            {showMandatory && (
              <MandatoryCandidates studentId={studentId} first={first} canEdit={isMine} canPick={isAdvisor} onStatus={setScheduleStatus} onSaved={setToast} />
            )}
          </div>
        )}

        <Toast message={toast} onClose={closeToast} />
=======
            {/* The ID card and this term's advising card side by side (stacked on narrow screens). */}
            {!embedded ? (
              <div className="details-pair">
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
                      // Standing: normal student, advising student, or on probation (the student type plus probation).
                      ['Standing', student.academicStanding === 'Probation' ? 'Probation' : `${student.studentType || 'Advising'} student`],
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
                {/* The header chip shows the schedule status; viewers without it get the status row on the card instead. */}
                <AdvisingSummary studentId={student.id} firstName={first} mine={isMine} bare showSchedule={!chip} />
              </div>
            ) : (
              <AdvisingSummary studentId={student.id} firstName={first} mine={isMine} />
            )}
          </div>
        )}
>>>>>>> origin/main
      </RecordTabs>
    </Shell>
  );
}
