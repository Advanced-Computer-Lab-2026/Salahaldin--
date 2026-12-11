import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamTimetablePage.css';
import './ExamClashesPage.css';
import './ExamMovePage.css';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { range12 } from '../../utils/appointments.js';
import { periodName } from '../../utils/examPeriods.js';
import ExamMoveHistory from './ExamMoveHistory.jsx';

// Exam timetabling, screen 5 (Administrator, Coordinator): one exam's moves, newest first: who moved it, from where to
// where, what it did to the students, and why. The Coordinator can move it from here.
//   /admin/exams/periods/:periodId/exams/:examId/history   ·   /coordinator/exams/:periodId/exams/:examId/history

const VIEWERS = {
  administrator: { segment: 'ADMINISTRATOR', list: '/admin/exams/periods', canMove: false },
  coordinator: { segment: 'COORDINATOR', list: '/coordinator/exams', canMove: true }
};

const dayText = (date) => `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}/${date.slice(0, 4)}`;

export default function ExamHistoryPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const { periodId, examId } = useParams();
  const location = useLocation();
  const timetableTo = `${viewer.list}/${periodId}`;
  const [view, setView] = useState({ status: 'loading', exam: null, period: null, error: null });
  const [reloadKey, setReloadKey] = useState(0);

  // The exam (its course and where it is now) and the period's name.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([examPeriodsApi.exams(periodId, undefined, { signal }), examPeriodsApi.get(periodId, { signal })])
      .then(([exams, period]) => setView({ status: 'ready', exam: exams.find((e) => e._id === examId) || null, period, error: null }))
      .catch((err) => err.name !== 'AbortError' && setView({ status: 'error', exam: null, period: null, error: err }));
    return () => controller.abort();
  }, [periodId, examId, reloadKey]);

  const { exam, period } = view;
  const code = exam?.course?.courseCode;
  const missing = (view.status === 'error' && [400, 404].includes(view.error?.status)) || (view.status === 'ready' && !exam);

  let body;
  if (missing) {
    body = (
      <S3State
        title="Exam not found"
        action={
          <Link className="btn" to={view.status === 'ready' ? timetableTo : viewer.list}>
            {view.status === 'ready' ? 'Back to the timetable' : 'Back to exam periods'}
          </Link>
        }
      >
        This exam is not in this exam period, or the link is wrong.
      </S3State>
    );
  } else if (view.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        The exam could not load. {view.error?.message}
      </S3State>
    );
  } else if (view.status === 'loading') {
    body = (
      <p className="px" role="status">
        Loading…
      </p>
    );
  } else {
    body = (
      <section className="win" aria-labelledby="eh-t">
        <div className="win-t wt">
          <span className="t" id="eh-t">
            Moves
          </span>
        </div>
        <ExamMoveHistory periodId={periodId} examId={examId} />
      </section>
    );
  }

  const where =
    exam &&
    (exam.status === 'Scheduled'
      ? `Now ${exam.weekday} ${dayText(exam.date)}, ${range12(exam.startTime, exam.endTime)}`
      : exam.status === 'NoExam'
        ? 'Has no exam in this period'
        : 'Not placed now');

  return (
    <Shell path={[viewer.segment, 'EXAMS', 'HISTORY']} backTo={location.state?.back || timetableTo} help="Every time a coordinator moved this exam, with the reason they gave.">
      <div className="s3">
        <PageHead
          title={code ? `${code} exam history` : 'Exam history'}
          subtitle={exam ? `${exam.course?.courseName || ''} · ${periodName(period)} · ${where}` : 'The moves of one exam.'}
          actions={
            exam && (
              <div className="row wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <Link className="btn" to={`${timetableTo}?exam=${examId}`}>
                  <i className="ic ic-cal" aria-hidden="true" />
                  Timetable
                </Link>
                {viewer.canMove && exam.status !== 'NoExam' && (
                  <Link className="btn pri" to={`${timetableTo}?move=${examId}`}>
                    <i className="ic ic-clock" aria-hidden="true" />
                    {exam.status === 'Scheduled' ? 'Move it' : 'Place it'}
                  </Link>
                )}
              </div>
            )
          }
        />
        {body}
      </div>
    </Shell>
  );
}
