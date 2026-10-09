import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import AccountStatusPanel from '../../components/AccountStatusPanel.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { useAuth } from '../../state/AuthContext.jsx';

// One student's details page (req 6-9), opened from the students directory
// (/coordinator/people/:studentId and /admin/people/:studentId).
export default function StudentDetailsPage() {
  const { user } = useAuth();
  const { studentId } = useParams();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const isAdmin = user?.role === 'Administrator';
  const roleSegment = isAdmin ? 'ADMINISTRATOR' : 'COORDINATOR';
  // The directory restores its filters and focuses this student's row when it opens again.
  const listPath = isAdmin ? '/admin/people' : '/coordinator/people';

  // A new page starts at the top.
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
        setDetail({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const student = detail.data;
  // The advising details (req 53, 61) and academic history (req 54) pages exist for advising students
  // and are open to Coordinators here.
  const canOpenHistory = user?.role === 'Coordinator' && student?.role === 'AdvisingStudent';

  return (
    <Shell
      path={[roleSegment, 'STUDENTS', 'STUDENT_DETAILS']}
      backTo={listPath}
      tip="Back returns to the student list as you left it."
      keybar={[
        { label: 'STUDENT', value: student?.studentId || '–' },
        { label: 'STATUS', value: student?.workflowStatus || '–' }
      ]}
    >
      <PageHead
        title={student?.fullName || 'Student details'}
        subtitle={
          student
            ? [student.studentId, student.gucEmail].filter(Boolean).join(' · ')
            : detail.status === 'error'
              ? 'This student could not be opened.'
              : 'Loading the student…'
        }
        actions={
          student && (
            <div className="row wrap">
              {/* req 31: every student's weekly schedule, read-only, for the Coordinator and Administrator */}
              <Link className="btn" to={`${listPath}/${student.id}/schedule`}>
                <i className="ic ic-cal" aria-hidden="true" />
                Weekly schedule
              </Link>
              {canOpenHistory && (
                <>
                  <Link className="btn" to={`/coordinator/people/${student.id}/advising`}>
                    <i className="ic ic-user" aria-hidden="true" />
                    Advising details
                  </Link>
                  <Link className="btn" to={`/coordinator/people/${student.id}/history`}>
                    <i className="ic ic-book" aria-hidden="true" />
                    Academic history
                  </Link>
                  <Link className="btn" to={`/coordinator/people/${student.id}/transcript`}>
                    <i className="ic ic-file" aria-hidden="true" />
                    Transcript
                  </Link>
                  <Link className="btn" to={`/coordinator/people/${student.id}/preferences`}>
                    <i className="ic ic-list" aria-hidden="true" />
                    Preferences
                  </Link>
                </>
              )}
            </div>
          )
        }
      />

      {detail.status === 'error' && (
        <div className="col" style={{ gap: 16 }}>
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 8 }}>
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

      {/* req 10: only the Administrator can activate or deactivate the account. */}
      {isAdmin && detail.status === 'ready' && (
        <AccountStatusPanel
          account={student}
          onChange={(isActive) => {
            setDetail((prev) => ({ ...prev, data: { ...prev.data, isActive } }));
            setToast(`${student.fullName}'s account was ${isActive ? 'activated' : 'deactivated'}.`);
          }}
        />
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}

function StudentDetail({ student, assignTo }) {
  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap" style={{ gap: 12 }}>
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
            <dd>{formatDateTime(student.lastUpdate)}</dd>
            <dt>Advisor</dt>
            <dd>
              <div className="row wrap" style={{ gap: '8px 16px', alignItems: 'flex-start', marginBottom: 6 }}>
                <span>
                  {student.assignedAdvisor ? (
                    <>
                      {student.assignedAdvisor.fullName}
                      <span className="sub mut" style={{ display: 'block' }}>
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
