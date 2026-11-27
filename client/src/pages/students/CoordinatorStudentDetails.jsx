import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import IdCard, { initialsOf } from '../../components/paper/IdCard.jsx';
import Rolodex from '../../components/paper/Rolodex.jsx';
import Fold from '../../components/paper/Fold.jsx';
import RecordTabs from '../../components/RecordTabs.jsx';
import ChangeAdvisorModal from '../../components/ChangeAdvisorModal.jsx';
import AdvisingSummary from '../advisor/AdvisingSummary.jsx';
import MandatoryCandidates from '../advisor/MandatoryCandidates.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDate, formatDay, formatTime } from '../../utils/formatDate.js';
import { workflowNext } from '../../utils/workflowNext.js';
import './CoordinatorStudentDetails.css';

const BASE = '/coordinator/people';
const TURN = 'Your turn: ';
const ADVISING_STEPS = ['Not started', 'Draft', 'Ready for review', 'Accepted', 'Awaiting payment choice', 'Processed'];
const ADVISING_AT = {
  'Not Started': 0,
  Draft: 1,
  Reopened: 1,
  'Ready for Student Review': 2,
  'Change Request Pending': 2,
  'Pending Approval': 3,
  'Ready to Process': 4,
  'Awaiting Payment Choice': 4,
  'Deferred to Next Installment': 4,
  Processed: 5
};
const NORMAL_STEPS = ['Schedule not assigned', 'Schedule assigned', 'Swap'];
const NORMAL_AT = { 'Schedule Not Assigned': 0, 'Schedule Assigned': 1, 'Swap Request Open': 2, 'Swap Completed': 2, 'Swap Withdrawn': 2, 'Swap Expired': 2 };
const STANDING = { 'Good Academic Standing': 'Good standing' };
const sentence = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() : '');
const when = (value) => (value ? `${formatDay(value)}, ${formatTime(value)}` : '—');

function blocking(step) {
  if (!step || step === 'None') return null;
  if (step === 'Student must choose a payment option') return ['Student action:', 'choose pay now or next installment'];
  if (step === 'Waiting for a schedule to be assigned') return ['Coordinator action:', 'assign a schedule template'];
  if (step === 'Waiting for a swap partner') return ['Student action:', 'wait for a swap partner'];
  const match = /^(Advisor|Student|Coordinator) must (.+)$/.exec(step);
  return match ? [`${match[1]} action:`, match[2]] : [null, step];
}

function waitingOn(step) {
  if (!step || step === 'None') return null;
  if (/^Coordinator/.test(step) || step === 'Waiting for a schedule to be assigned') return 'your turn';
  if (/^Advisor/.test(step)) return 'waiting for the advisor';
  return 'waiting for the student';
}

function Track({ advising, status }) {
  const steps = advising ? ADVISING_STEPS : NORMAL_STEPS;
  const at = (advising ? ADVISING_AT : NORMAL_AT)[status] ?? 0;
  const done = status === 'Processed';
  return (
    <div className={`csd-wf ${advising ? '' : 'n3'}`.trim()} role="list" aria-label={`Workflow: step ${at + 1} of ${steps.length}, ${sentence(status)}`}>
      {steps.map((label, i) => {
        const state = i < at || (done && i === at) ? 'done' : i === at ? 'now' : 'next';
        return (
          <span key={label} role="listitem" className={`csd-ws ${state}`}>
            <i aria-hidden="true">{state === 'done' ? '✓' : state === 'now' ? '●' : ''}</i>
            <b>{state === 'now' ? sentence(status) : label}</b>
          </span>
        );
      })}
    </div>
  );
}

export default function CoordinatorStudentDetails({ section = 'overview' }) {
  const { studentId } = useParams();
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '', code: null });
  const [load, setLoad] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [studentId]);

  useEffect(() => {
    const controller = new AbortController();
    setDetail({ status: 'loading', data: null, error: '', code: null });
    studentsApi
      .detail(studentId, { signal: controller.signal })
      .then((data) => setDetail({ status: 'ready', data, error: '', code: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setDetail({ status: 'error', data: null, error: cleanMessage(err.message), code: err.status });
      });
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const student = detail.data;
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const changing = searchParams.get('advisor') === '1' && student?.role === 'AdvisingStudent';
  const closeChange = () => setSearchParams({}, { replace: true });
  const advisorId = student?.assignedAdvisor?.id;
  useEffect(() => {
    setLoad(null);
    if (!advisorId) return undefined;
    const controller = new AbortController();
    studentsApi
      .list({ advisor: advisorId, limit: 1 }, { signal: controller.signal })
      .then((data) => setLoad(data?.total ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, [advisorId]);

  const advising = student?.role === 'AdvisingStudent';
  const progress = section === 'progress' && advising;
  const firstName = student?.fullName?.split(' ')[0] || 'the student';
  const next = student
    ? workflowNext({
        blockingStep: student.blockingStep,
        workflowStatus: student.workflowStatus,
        advisorName: student.assignedAdvisor?.fullName,
        studentName: student.fullName
      })
    : '';
  const mine = next.startsWith(TURN);
  const block = student ? blocking(student.blockingStep) : null;
  const standing = STANDING[student?.academicStanding] || student?.academicStanding;
  const gpa = student?.gpa != null && Number.isFinite(Number(student.gpa)) ? Number(student.gpa).toFixed(2) : null;
  const current = (student?.advisorHistory || []).find((entry) => !entry.unassignedAt && entry.advisor?.id === advisorId);

  const workflow = student && (
    <Fold
      id="csd.workflow"
      level="h2"
      title={`Scheduling workflow${student.academicTerm ? ` · ${student.academicTerm}` : ''}`}
      summary={[sentence(student.workflowStatus), waitingOn(student.blockingStep)].filter(Boolean).join(' · ')}
    >
      <Track advising={advising} status={student.workflowStatus} />
      <div className="csd-wl">
        <div className="csd-blk" role="status">
          <i className={`ic ${block ? 'ic-warn' : 'ic-check'}`} aria-hidden="true" />
          <span>
            <span className="k">Blocking step</span>
            {block ? (
              <>
                {block[0] && <b>{block[0]}</b>} {block[1]}
              </>
            ) : (
              'None'
            )}
          </span>
        </div>
        <span className="csd-up">
          <span className="k">Last update</span>
          {student.lastUpdate ? when(student.lastUpdate) : 'No activity yet'}
        </span>
      </div>
    </Fold>
  );

  return (
    <Shell
      path={['COORDINATOR', 'PEOPLE', student?.fullName || 'STUDENT_DETAILS']}
      backTo={BASE}
      help="Change advisor keeps everything else about the student. Mandatory courses are selected before any other course in the schedule."
    >
      <PageHead
        title={student?.fullName || 'Student details'}
        chip={student && <span className="chip blue">{student.studentType} student</span>}
        subtitle={
          student
            ? student.isActive
              ? 'Account active'
              : 'Account deactivated'
            : detail.status === 'error'
              ? 'This student could not be opened.'
              : 'Loading the student…'
        }
        box={
          student &&
          (mine ? (
            <NextBox>{` ${next.slice(TURN.length)}`}</NextBox>
          ) : (
            <NextBox turn={false} icon={student.blockingStep === 'None' ? 'check' : 'clock'}>
              {next}
            </NextBox>
          ))
        }
      />
      <RecordTabs studentId={studentId} current={progress ? 'progress' : 'overview'} isAdvising={advising} student={student} failedStatus={detail.code}>
        {detail.status === 'error' && (
          <div className="alert" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-8">
              <b className="px">Could not open this student</b>
              <span>{detail.error}</span>
              <div className="row u-gap-8">
                <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
                <Link className="btn sm" to={BASE}>
                  Back to People
                </Link>
              </div>
            </div>
          </div>
        )}

        {detail.status === 'loading' && (
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        )}

        {student && progress && (
          <section className="win csd-win" aria-label="Progress">
            {workflow}
            <MandatoryCandidates studentId={student.id} first={firstName} canEdit canPick onSaved={setToast} />
          </section>
        )}

        {student && !progress && (
          <>
            <section className="win csd-win" aria-label="Student details">
              <div className="csd-top">
                <div className="csd-col">
                  <Fold
                    id="csd.profile"
                    level="h2"
                    title="Profile"
                    summary={[
                      [student.major, student.currentSemester].filter((v) => v != null).join(' '),
                      standing && standing.toLowerCase(),
                      gpa && `GPA ${gpa}`
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    <IdCard
                      wide
                      name={student.fullName}
                      initials={initialsOf(student.fullName)}
                      role={`${student.studentType} student`}
                      rows={[
                        ['ID', student.studentId || '—'],
                        ['Faculty', student.faculty || '—'],
                        [
                          'Major',
                          [student.major || 'No major', student.currentSemester != null && `Semester ${student.currentSemester}`].filter(Boolean).join(' · ')
                        ],
                        [
                          'Standing',
                          [standing || '—', gpa && `GPA ${gpa}`, student.completedHours != null && `${student.completedHours} h`].filter(Boolean).join(' · ')
                        ],
                        ['Email', student.gucEmail]
                      ]}
                    />
                  </Fold>
                </div>
                {advising && (
                  <Fold
                    id="csd.advising"
                    level="h2"
                    title="Advising"
                    summary={[student.assignedAdvisor?.fullName || 'No advisor yet', student.advisingReason && student.advisingReason.toLowerCase()]
                      .filter(Boolean)
                      .join(' · ')}
                    right={
                      <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => setSearchParams({ advisor: '1' })}>
                        {student.assignedAdvisor ? 'Change advisor…' : 'Assign advisor…'}
                      </button>
                    }
                  >
                    <div className="csd-advb">
                      <Rolodex
                        label="Advisor"
                        empty="No advisor is assigned yet."
                        cards={
                          student.assignedAdvisor
                            ? [
                                {
                                  tab: 'Advisor',
                                  title: student.assignedAdvisor.fullName,
                                  lines: [student.assignedAdvisor.gucEmail],
                                  when: [
                                    current?.assignedAt && `Since ${formatDate(current.assignedAt)}`,
                                    load != null && `${load} ${load === 1 ? 'student' : 'students'}`
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')
                                }
                              ]
                            : []
                        }
                      />
                      <AdvisingSummary bare hideSchedule studentId={student.id} firstName={firstName} />
                    </div>
                  </Fold>
                )}
                {!advising && workflow}
              </div>
            </section>
          </>
        )}
      </RecordTabs>
      {changing && (
        <ChangeAdvisorModal
          student={student}
          onClose={closeChange}
          onChanged={(updated, message) => {
            setDetail((prev) => ({ ...prev, data: { ...prev.data, ...updated } }));
            closeChange();
            setToast(message);
          }}
        />
      )}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
