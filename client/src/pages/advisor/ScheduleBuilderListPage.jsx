import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { QuickViews, ResultCaption } from '../../components/ui/FilterBar.jsx';
import StatusCell from '../../components/status/StatusCell.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { fetchAdvisingStudents } from '../../services/advisingStudentsApi.js';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { normalizeValidation } from '../../utils/draftSchedule.js';
import { nextStep } from '../../utils/statusSentence.js';
import { termName } from '../../utils/academicTerms.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDay, formatTime } from '../../utils/formatDate.js';
import './ScheduleBuilderListPage.css';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const keepAbort = (err) => (err.name === 'AbortError' ? Promise.reject(err) : null);

function useDraftFacts(students) {
  const [facts, setFacts] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setFacts({});
    students
      .filter((student) => student.workflowStatus === 'Not Started')
      .forEach((student) => {
        studentsApi
          .advisingSummary(student.id, options)
          .then((summary) =>
            setFacts((current) => ({
              ...current,
              [student.id]: { hours: { selectedCreditHours: 0, allowedCreditHours: summary?.allowance?.allowedHours ?? null }, check: null }
            }))
          )
          .catch(() => {});
      });
    students
      .filter((student) => student.workflowStatus && student.workflowStatus !== 'Not Started')
      .forEach((student) => {
        Promise.all([
          draftSchedulesApi.creditHours(student.id, undefined, options).catch(keepAbort),
          draftSchedulesApi.validation(student.id, undefined, options).catch(keepAbort)
        ])
          .then(([hours, check]) => setFacts((current) => ({ ...current, [student.id]: { hours, check: check ? normalizeValidation(check) : null } })))
          .catch(() => {});
      });
    return () => controller.abort();
  }, [students]);
  return facts;
}

function HoursCell({ fact }) {
  const hours = fact?.hours;
  if (!hours) return <span className="mut">—</span>;
  const allowed = hours.allowedCreditHours ?? hours.maximumCreditHours;
  const selected = hours.selectedCreditHours ?? 0;
  return (
    <span className="col">
      <span>
        <b className="sbl-h">{selected}</b> of {allowed ?? '—'} h
      </span>
      {allowed != null && allowed > 0 && (
        <progress className="sbl-bar" max={allowed} value={Math.min(selected, allowed)}>
          {selected} of {allowed} h
        </progress>
      )}
    </span>
  );
}

function ProblemsCell({ student, fact }) {
  if (student.workflowStatus === 'Not Started') return <span className="mut">Not built yet</span>;
  const check = fact?.check;
  if (!check) return <span className="mut">—</span>;
  if (check.blocking === 0) return <span className="sbl-ok">None ✓</span>;
  return <span className="sbl-bad">{plural(check.blocking, 'problem', 'problems')}</span>;
}

export default function ScheduleBuilderListPage() {
  const { user } = useAuth();
  const viewer = useMemo(() => ({ id: user?.id ?? user?._id, role: getRoleKey(user) }), [user]);
  const [searchParams, setSearchParams] = useSearchParams();
  const yourTurn = searchParams.get('view') === 'turn';
  const term = useCurrentTerm();
  const [list, setList] = useState({ status: 'loading', students: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setList({ status: 'loading', students: [], error: '' });
    fetchAdvisingStudents({ advisor: 'me' }, { signal: controller.signal })
      .then(({ students }) => setList({ status: 'ready', students, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setList({ status: 'error', students: [], error: cleanMessage(err.message) });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const facts = useDraftFacts(list.students);
  const turn = useMemo(() => list.students.filter((student) => nextStep(student, viewer).mine), [list.students, viewer]);
  const rows = yourTurn ? turn : list.students;
  const setView = (view) => setSearchParams(view ? { view } : {}, { replace: true });

  const columns = useMemo(
    () => [
      {
        key: 'student',
        header: 'Student · major',
        width: 'minmax(0, 1.1fr)',
        render: (student) => (
          <span className="sbl-who">
            <span className="nm">{student.fullName}</span>
            <span className="sub">
              {[student.studentId, student.major, student.currentSemester ? `Semester ${student.currentSemester}` : null].filter(Boolean).join(' · ')}
            </span>
          </span>
        )
      },
      {
        key: 'status',
        header: 'Schedule status · next step',
        width: 'minmax(0, 1.9fr)',
        render: (student) => <StatusCell student={student} viewer={viewer} />
      },
      { key: 'hours', header: 'Credit hours', width: '150px', render: (student) => <HoursCell fact={facts[student.id]} /> },
      { key: 'problems', header: 'Problems', width: '150px', render: (student) => <ProblemsCell student={student} fact={facts[student.id]} /> },
      {
        key: 'lastUpdate',
        header: 'Last update',
        width: '124px',
        render: (student) =>
          student.lastUpdate ? (
            <span className="sbl-upd">
              {formatDay(student.lastUpdate)}
              <span className="sub">{formatTime(student.lastUpdate)}</span>
            </span>
          ) : (
            <span className="mut">No activity yet</span>
          )
      }
    ],
    [facts, viewer]
  );

  const ready = list.status === 'ready';
  const views = [
    { key: 'turn', label: 'Your turn', count: turn.length },
    { key: '', label: 'All my students', count: list.students.length }
  ];

  return (
    <Shell path={['ADVISOR', 'SCHEDULE_BUILDER']} help="Your turn lists the drafts waiting on you. Open a student to build or continue their schedule.">
      <PageHead
        title="Schedule builder"
        subtitle={`${term ? `${termName(term)} · ` : ''}your assigned advising students`}
        actions={
          ready &&
          list.students.length > 0 && (
            <QuickViews
              label="Show"
              value={yourTurn ? 'turn' : ''}
              options={views.map((view) => ({ value: view.key, label: view.label, count: view.count }))}
              onChange={setView}
            />
          )
        }
      />

      {list.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sbl-fail">
            <b className="px">Could not load your students</b>
            <span>{list.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {list.status !== 'error' && (
        <Window label="My students" bodyClassName={null}>
          {ready && list.students.length > 0 && <ResultCaption shown={rows.length} total={list.students.length} noun="students" />}
          {ready && yourTurn && list.students.length > 0 && rows.length === 0 ? (
            <div className="emp3 sbl-none">
              <i className="ic ic-check lg" aria-hidden="true" />
              <span>Nothing is waiting on you. Every draft is with a student or finished.</span>
              <button type="button" className="btn sm" onClick={() => setView('')}>
                Show all my students
              </button>
            </div>
          ) : (
            <DataTable
              label="My assigned advising students"
              className="sbl-table"
              columns={columns}
              rows={rows}
              loading={list.status === 'loading'}
              getRowKey={(student) => student.id}
              getRowHref={(student) => `/advisor/students/${student.id}/schedule`}
              getRowLabel={(student) => `Open the schedule builder for ${student.fullName}`}
              emptyTitle="No assigned students"
              emptyMessage="No advising student is assigned to you yet. A coordinator assigns them on Assign advisor."
            />
          )}
        </Window>
      )}
    </Shell>
  );
}
