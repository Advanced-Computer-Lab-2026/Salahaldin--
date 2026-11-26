import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import AccountStatusPanel from '../../components/AccountStatusPanel.jsx';
import RecordTabs, { RecordSection } from '../../components/RecordTabs.jsx';
import AdvisingDetailsPage from '../advisor/AdvisingDetailsPage.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { useAuth } from '../../state/AuthContext.jsx';
import CoordinatorStudentDetails from './CoordinatorStudentDetails.jsx';

export default function StudentDetailsPage() {
  const { user } = useAuth();
  return user?.role === 'Coordinator' ? <CoordinatorStudentDetails /> : <AdminStudentDetails />;
}

function AdminStudentDetails() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const isAdmin = user?.role === 'Administrator';
  const roleSegment = isAdmin ? 'ADMINISTRATOR' : 'COORDINATOR';
  const listPath = isAdmin ? '/admin/people' : '/coordinator/people';

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [studentId]);

  useEffect(() => {
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '' });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setDetail({ status: 'error', data: null, error: err.message, code: err.status });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const student = detail.data;
  const isAdvising = student?.role === 'AdvisingStudent';
  const canOpenHistory = user?.role === 'Coordinator' && isAdvising;

  return (
    <Shell path={[roleSegment, 'STUDENTS', student?.fullName || 'STUDENT_DETAILS']} backTo={listPath} help="Back returns to the student list as you left it.">
      <PageHead
        title={student?.fullName || 'Student details'}
        subtitle={student ? undefined : detail.status === 'error' ? 'This student could not be opened.' : 'Loading the student…'}
      />
      <RecordTabs studentId={studentId} current="overview" isAdvising={isAdvising} student={student} failedStatus={detail.code}>
        {detail.status === 'error' && (
          <div className="col u-gap-16">
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-8">
                <b className="px">Could not open this student</b>
                <span>{detail.error}</span>
                <div>
                  <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    Try again
                  </button>
                </div>
              </div>
            </div>
            <div>
              <Link className="btn" to={listPath}>
                <i className="ic ic-left" aria-hidden="true" />
                Back to the student list
              </Link>
            </div>
          </div>
        )}

        {detail.status !== 'error' && (
          <Window title="Student details" icon="user">
            {detail.status === 'loading' ? (
              <p className="px" role="status">
                Loading
                <span className="cur" />
              </p>
            ) : (
              <StudentDetail student={student} assignTo={canOpenHistory ? `/coordinator/people/${student.id}/advisor` : null} />
            )}
          </Window>
        )}

        {isAdmin && detail.status === 'ready' && (
          <AccountStatusPanel
            account={student}
            onChange={(isActive) => {
              setDetail((prev) => ({ ...prev, data: { ...prev.data, isActive } }));
              setToast(`${student.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}.`);
            }}
          />
        )}

        {isAdvising && detail.status === 'ready' && (
          <RecordSection title="Advising" id="advising">
            <AdvisingDetailsPage />
          </RecordSection>
        )}

        <Toast message={toast} onClose={closeToast} />
      </RecordTabs>
    </Shell>
  );
}

function StudentDetail({ student, assignTo }) {
  return (
    <div className="col u-gap-16">
      <div className="row wrap u-gap-12">
        <h2 className="h2">{student.fullName}</h2>
        <span className={`chip plain ${student.studentType === 'Normal' ? 'blue' : 'amber'}`}>{student.studentType} student</span>
        <span className={`chip ${student.isActive ? 'green' : 'red'}`}>{student.isActive ? 'Active' : 'Deactivated'}</span>
      </div>

      <div className="g2">
        <div className="win in">
          <div className="win-t">
            <span className="t">Profile</span>
          </div>
          <dl className="dl win-b">
            <dt>Student ID</dt>
            <dd>{student.studentId || '—'}</dd>
            <dt>GUC email</dt>
            <dd>{student.gucEmail}</dd>
            <dt>Faculty</dt>
            <dd>{student.faculty || '—'}</dd>
            <dt>Major</dt>
            <dd>{student.major || '—'}</dd>
            <dt>Semester</dt>
            <dd>{student.currentSemester ?? '—'}</dd>
            <dt>Standing</dt>
            <dd>
              <span className={`chip ${student.academicStanding === 'Probation' ? 'red' : 'green'}`}>{student.academicStanding || '—'}</span>
            </dd>
            <dt>GPA</dt>
            <dd>{student.gpa != null && Number.isFinite(Number(student.gpa)) ? Number(student.gpa).toFixed(2) : '—'}</dd>
            <dt>Completed</dt>
            <dd>{student.completedHours !== null ? `${student.completedHours} credit hours` : '—'}</dd>
          </dl>
        </div>

        <div className="win in">
          <div className="win-t">
            <span className="t">Scheduling workflow</span>
          </div>
          <dl className="dl win-b">
            <dt>Term</dt>
            <dd>{student.academicTerm || '—'}</dd>
            <dt>Status</dt>
            <dd>
              <span className={statusChipClass(student.workflowStatus)}>{student.workflowStatus}</span>
            </dd>
            <dt>Blocking step</dt>
            <dd>{student.blockingStep === 'None' ? 'Nothing is waiting' : student.blockingStep}</dd>
            <dt>Last update</dt>
            <dd>{student.lastUpdate ? formatDateTime(student.lastUpdate) : 'No activity yet'}</dd>
            <dt>Advisor</dt>
            <dd>
              <div className="row wrap u-gap-8px-16px u-ai-flex-start u-mb-6">
                <span>
                  {student.assignedAdvisor ? (
                    <>
                      {student.assignedAdvisor.fullName}
                      <span className="sub mut u-d-block">
                        {student.assignedAdvisor.gucEmail}
                      </span>
                    </>
                  ) : student.role === 'AdvisingStudent' ? (
                    'No advisor assigned yet'
                  ) : (
                    'Not applicable'
                  )}
                </span>
                {assignTo && (
                  <Link className="btn sm" to={assignTo}>
                    <i className="ic ic-user" aria-hidden="true" />
                    {student.assignedAdvisor ? 'Change advisor' : 'Assign advisor'}
                  </Link>
                )}
              </div>
            </dd>
            {student.advisingReason && (
              <>
                <dt>Advising reason</dt>
                <dd>{student.advisingReason}</dd>
              </>
            )}
          </dl>
        </div>
      </div>
    </div>
  );
}
