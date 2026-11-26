import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import FolderTree from '../../components/paper/FolderTree.jsx';
import WhatHappens from '../../components/paper/WhatHappens.jsx';
import Fold, { FoldAll } from '../../components/paper/Fold.jsx';
import { ConfirmWindow, DecidedPane, Split, StudentFold, firstName } from '../../components/requests/Decide.jsx';
import { LoadError, LoadingWindow } from '../../components/requests/RequestParts.jsx';
import { graduationPlansApi } from '../../services/graduationPlansApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';

const BACK = '/coordinator/inbox/plans';
const when = (value) => (value ? `${formatDay(value)}, ${formatTime(value)}` : '—');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const toFile = (c) => ({
  id: c.id || c._id || c.courseCode,
  code: c.courseCode,
  name: c.courseName,
  offered: (c.offeringSeason || []).join(' / '),
  hours: c.creditHours ?? 0
});

const GROUPS = [
  ['placed', /not assigned to a term|assigned more than once|not one of the student|not the next|exit exam/i],
  ['season', /only offered in/i],
  ['prereq', /earlier term than|prerequisite/i],
  ['limit', /credit hours, more than|allowance/i]
];

function planChecks(problems, first, limit, exitCode) {
  const of = (key) => problems.filter((p) => GROUPS.find(([k, re]) => k === key && re.test(p)));
  const known = new Set(GROUPS.flatMap(([key]) => of(key)));
  const item = (key, ok) => {
    const bad = of(key);
    return bad.length ? { kind: 'n', text: bad.map((p) => cleanMessage(p)).join(' ') } : { kind: 'y', text: ok };
  };
  return [
    item('placed', `Every remaining course is placed${exitCode ? ` (${exitCode} by its approved exit exam)` : ''}`),
    item('season', 'Each course is in a season it is offered in'),
    item('prereq', 'Prerequisites come before the courses that need them'),
    item('limit', limit != null ? `Every term is within ${first}'s ${limit}-hour limit` : 'Every term is within the credit-hour limit'),
    ...problems.filter((p) => !known.has(p)).map((p) => ({ kind: 'n', text: cleanMessage(p) }))
  ];
}

export default function CoordinatorPlanReview() {
  const { planId } = useParams();
  const [view, setView] = useState({ status: 'loading', data: null, error: null });
  const [summary, setSummary] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [notice, setNotice] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [cameFromApp] = useState(location.key !== 'default');

  useEffect(() => {
    const controller = new AbortController();
    setView((v) => (v.status === 'ready' ? v : { status: 'loading', data: null, error: null }));
    graduationPlansApi
      .detail(planId, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: null }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err });
      });
    return () => controller.abort();
  }, [planId, reloadKey]);

  const plan = view.data;
  const studentId = plan?.student?.id;
  useEffect(() => {
    if (!studentId) return undefined;
    const controller = new AbortController();
    studentsApi
      .advisingSummary(studentId, { signal: controller.signal })
      .then(setSummary)
      .catch(() => {});
    return () => controller.abort();
  }, [studentId]);

  const closeToast = useCallback(() => setToast(''), []);
  const first = firstName(plan?.student?.fullName);
  const advisor = plan?.advisor?.fullName || 'The advisor';
  const advFirst = firstName(plan?.advisor?.fullName, 'The advisor');
  const submitted = plan?.status === 'Submitted';
  const returned = plan?.returnedByCoordinator;
  const decided = plan?.status === 'Accepted' || returned;
  const limit = summary?.allowance?.allowedHours ?? null;
  const exit = plan?.exitExamCourse;
  const problems = plan?.acceptanceProblems || [];

  const decide = async (decision, responseNote) => {
    let result;
    try {
      result = await graduationPlansApi.decide(planId, { decision, responseNote });
    } catch (err) {
      if (err.status === 409 || err.status === 404) {
        setConfirm(null);
        setNotice({ title: err.status === 404 ? 'Not found' : 'The plan changed', text: cleanMessage(err.message) });
        setReloadKey((k) => k + 1);
        return;
      }
      throw err;
    }
    setConfirm(null);
    setNotice(null);
    setView({ status: 'ready', data: { ...plan, ...result, byTerm: result.byTerm || plan.byTerm, acceptanceProblems: [] }, error: null });
    setToast(decision === 'Accepted' ? `Accepted. ${first} can see the plan.` : `Returned to ${advFirst} with your note.`);
  };

  const folders = plan
    ? [
        ...plan.byTerm.map((t) => ({ key: String(t.academicTerm.id), name: t.academicTerm.label, kind: 'term', limit, courses: t.courses.map(toFile) })),
        ...(exit ? [{ key: 'exit', name: 'Exit exam', kind: 'exit', meta: 'approved', courses: [toFile(exit)] }] : [])
      ]
    : [];
  const hours = folders.reduce((sum, f) => sum + f.courses.reduce((a, c) => a + (Number(c.hours) || 0), 0), 0);
  const termCount = plan?.byTerm.length || 0;
  const lastTerm = plan?.byTerm[termCount - 1]?.academicTerm?.label;
  const planLine = [
    `${plural(termCount, 'term', 'terms')}${exit ? ' and 1 exit exam' : ''}`,
    `${hours} hours`,
    !decided && lastTerm ? `ends ${lastTerm}` : null
  ]
    .filter(Boolean)
    .join(' · ');
  const checks = plan ? planChecks(problems, first, limit, exit?.courseCode) : [];
  const failing = checks.filter((c) => c.kind === 'n').length;

  const planFold = plan && (
    <Fold id={decided ? 'plan.done.tree' : 'plan.c.tree'} title="The plan" summary={planLine}>
      <FolderTree
        path={`C:\\${first.toUpperCase()}\\GRADUATION PLAN`}
        label={`${first}'s graduation plan`}
        folders={folders}
        totalText={`${hours} hours planned`}
      />
    </Fold>
  );
  const studentFold = plan && (
    <StudentFold foldId={decided ? 'plan.done.stu' : 'plan.c.stu'} student={plan.student} summary={summary} advisorName={plan.advisor?.fullName} />
  );

  return (
    <Shell
      path={['COORDINATOR', 'REQUESTS_INBOX', 'GRADUATION_PLAN']}
      backTo={BACK}
      onBack={(goToList) => (cameFromApp ? navigate(-1) : goToList())}
      help="Accept only if the student can finish every remaining requirement within one year."
    >
      <PageHead
        title="Graduation plan"
        chip={plan && <span className={statusChipClass(returned ? 'Returned' : plan.status)}>{returned ? 'Returned' : plan.status}</span>}
        subtitle={
          plan
            ? [plan.student?.fullName, plan.student?.studentId || 'no student ID', `by ${advisor}`, plan.submittedAt && `submitted ${when(plan.submittedAt)}`]
                .filter(Boolean)
                .join(' · ')
            : 'A graduation plan.'
        }
        actions={
          submitted ? (
            <>
              {failing > 0 && (
                <span className="why" id="plan-accept-why">
                  <i className="ic ic-warn" aria-hidden="true" />
                  {plural(failing, 'check fails', 'checks fail')}. Reject it with a note.
                </span>
              )}
              <button type="button" className="btn out-dan" aria-haspopup="dialog" onClick={() => setConfirm('Rejected')}>
                Reject…
              </button>
              <button
                type="button"
                className="btn pri"
                aria-haspopup="dialog"
                disabled={failing > 0}
                aria-describedby={failing > 0 ? 'plan-accept-why' : undefined}
                onClick={() => setConfirm('Accepted')}
              >
                Accept…
              </button>
            </>
          ) : undefined
        }
        box={
          plan &&
          (submitted ? (
            <NextBox> accept or reject, with a note.</NextBox>
          ) : (
            <NextBox turn={false} icon="check">
              {returned ? `Returned to ${advisor} as a private draft.` : `Accepted. ${first} can see the plan.`}
            </NextBox>
          ))
        }
      />

      {view.status === 'loading' && <LoadingWindow title="Graduation plan" text="Loading the plan" />}
      {view.status === 'error' && <LoadError error={view.error} onRetry={() => setReloadKey((k) => k + 1)} backTo={BACK} backLabel="Requests inbox" />}

      {notice && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-6">
            <b className="px">{notice.title}</b>
            <span>{notice.text}</span>
          </div>
        </div>
      )}

      {view.status === 'ready' && submitted && (
        <>
          <FoldAll />
          <section className="win dq-win" aria-label="The plan">
            {planFold}
            <Fold
              id="plan.c.checks"
              defaultOpen={false}
              title="Checks"
              summary={failing ? `${plural(failing, 'check fails', 'checks fail')}` : `All ${checks.length} pass`}
            >
              <WhatHappens
                title="Checked by the system · again when you accept"
                items={checks}
                footnote={`Accepting confirms ${first} can finish within one year.`}
              />
            </Fold>
            {studentFold}
          </section>
        </>
      )}

      {view.status === 'ready' && decided && (
        <Split decided>
          <section className="win" aria-label="The plan">
            {planFold}
            {studentFold}
          </section>
          <DecidedPane
            receipt={{
              title: 'Graduation plan decision',
              number: plan.student?.fullName,
              rows: [
                ['Result', returned ? `Returned to ${advisor}` : `Accepted · ${first} can see it`],
                ['Decided on', when(plan.respondedAt)]
              ],
              signature: plan.respondedBy ? { name: plan.respondedBy.fullName, role: 'Coordinator' } : null,
              stamp: { status: returned ? 'Returned' : 'Accepted', text: returned ? 'RETURNED' : 'ACCEPTED' }
            }}
            note={plan.responseNote}
            foot={
              returned
                ? `${advFirst} got an alert. The plan left the list; it comes back when ${advFirst} submits it again.`
                : `${advisor} and ${first} got an alert with this decision.`
            }
          />
        </Split>
      )}

      {view.status === 'ready' && !submitted && !decided && (
        <div className="alert info" role="status">
          <i className="ic ic-lock lg" aria-hidden="true" />
          <span>This plan is a private draft of its advisor. It is not waiting for you.</span>
        </div>
      )}

      {confirm && (
        <ConfirmWindow
          id="plan"
          title={`${confirm === 'Accepted' ? 'Accept' : 'Reject'} ${first}'s graduation plan?`}
          items={
            confirm === 'Accepted'
              ? [
                  { kind: 'y', text: `${first} can see the plan` },
                  { kind: 'y', text: `${advFirst} and ${first} get an alert with your decision and note` },
                  { kind: 'd', text: 'The plan stays read-only for good' }
                ]
              : [
                  { kind: 'n', text: `It goes back to ${advFirst} as a private draft, with your note` },
                  { kind: 'n', text: `${first} doesn't see it` },
                  { kind: 'y', text: `${advFirst} gets an alert` }
                ]
          }
          footnote={
            confirm === 'Accepted'
              ? `Accepting confirms ${first} can finish within one year. Every check runs again first.`
              : `${advFirst} can fix it and submit it again. It leaves this list until then.`
          }
          placeholder={`Why you accepted or rejected. ${advFirst} sees it; ${first} too if you accept.`}
          okLabel={confirm === 'Accepted' ? 'Accept plan' : 'Reject plan'}
          okTone={confirm === 'Accepted' ? 'pri' : 'dan'}
          onClose={() => setConfirm(null)}
          onDecide={(note) => decide(confirm, note)}
        />
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
