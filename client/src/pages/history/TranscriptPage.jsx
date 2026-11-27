import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Dropdown from '../../components/ui/Dropdown.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { transcriptApi } from '../../services/transcriptApi.js';
import { attendedYearsOf, normalizeTranscript, readYearParam, yearLabel } from '../../utils/transcript.js';
import { saveFile } from '../../utils/saveFile.js';
import EmptyState from '../../components/ui/EmptyState.jsx';
import './TranscriptPage.css';

const VIEWERS = {
  advisingStudent: {
    path: ['ADVISING_STUDENT', 'ACADEMIC_HISTORY', 'TRANSCRIPT'],
    backTo: () => '/advising/history'
  },
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'TRANSCRIPT'],
    backTo: (id) => `/advisor/students/${id}/records`
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'TRANSCRIPT'],
    backTo: (id) => `/coordinator/people/${id}/records`
  }
};

const COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1.6fr)',
    render: (row) => (
      <>
        <b className="u-fw-400">{row.code}</b>
        <span className="sub">{row.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '100px', render: (row) => row.hours ?? '—' },
  { key: 'grade', header: 'Grade', width: '120px', render: (row) => <span className="transcript-grade">{row.grade}</span> },
  { key: 'result', header: 'Result', width: '220px', render: (row) => <span className={row.result === 'passed' ? undefined : 'bad'}>{row.resultText}</span> }
];

const fileYear = (year) => yearLabel(year).replace('/', '-');

export default function TranscriptPage() {
  const { user } = useAuth();
  const params = useParams();
  const location = useLocation();
  const [openedDirectly] = useState(location.key === 'default');
  const [searchParams, setSearchParams] = useSearchParams();
  const roleKey = getRoleKey(user);
  const viewer = VIEWERS[roleKey] || VIEWERS.advisingStudent;
  const isStudent = roleKey === 'advisingStudent';
  const studentId = isStudent ? (user?.id ?? user?._id) : params.studentId;
  const year = readYearParam(searchParams.get('year'));

  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [years, setYears] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [download, setDownload] = useState({ busy: false, error: '' });
  const [toast, setToast] = useState('');
  const fellBack = useRef(false);

  useEffect(() => {
    if (!studentId) {
      setView({ status: 'error', data: null, error: 'This student could not be found.' });
      return undefined;
    }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setView({ status: 'loading', data: null, error: '' });
    setDownload({ busy: false, error: '' });

    const load = async () => {
      if (year === null) {
        const found = attendedYearsOf(await transcriptApi.years(studentId, options));
        setYears(found);
        if (found.length === 0) {
          setView({ status: 'empty', data: null, error: '' });
          return;
        }
        setSearchParams({ year: String(found[found.length - 1]) }, { replace: true });
        return;
      }
      try {
        const data = normalizeTranscript(await transcriptApi.year(studentId, year, options));
        fellBack.current = false;
        setYears(data.years);
        setView({ status: 'ready', data, error: '' });
      } catch (err) {
        if (err.status !== 404 || fellBack.current) throw err;
        fellBack.current = true;
        setSearchParams({}, { replace: true });
      }
    };

    load().catch((err) => {
      if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message });
    });
    return () => controller.abort();
  }, [studentId, year, reloadKey, setSearchParams]);

  const closeToast = useCallback(() => setToast(''), []);

  const data = view.data;
  const isReady = view.status === 'ready';
  const student = data?.student;
  const totals = data?.totals;
  const label = isReady ? yearLabel(data.year) : year !== null ? yearLabel(year) : '';

  const selectYear = (next) => {
    if (next !== year) setSearchParams({ year: String(next) }, { replace: true });
  };

  const downloadPdf = async () => {
    setDownload({ busy: true, error: '' });
    try {
      const blob = await transcriptApi.download(studentId, data.year);
      saveFile(blob, `transcript-${student.studentId || 'student'}-${fileYear(data.year)}.pdf`);
      setDownload({ busy: false, error: '' });
      setToast(`Transcript ${yearLabel(data.year)} downloaded as a PDF.`);
    } catch (err) {
      setDownload({ busy: false, error: cleanMessage(err.message) });
    }
  };

  const title = !isStudent && student?.fullName ? `Transcript · ${student.fullName}` : 'Transcript';
  const subtitle = [student?.fullName, student?.studentId, student?.major, 'the PDF is always the year on screen'].filter(Boolean).join(' · ');

  const printPdf = async () => {
    const tab = window.open('', '_blank');
    setDownload({ busy: true, error: '' });
    try {
      const blob = await transcriptApi.download(studentId, data.year);
      if (tab) {
        const url = URL.createObjectURL(blob);
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        setToast('The transcript opened in a new tab. Use its Print button.');
      } else {
        saveFile(blob, `transcript-${student.studentId || 'student'}-${fileYear(data.year)}.pdf`);
        setToast('The new tab was blocked, so the PDF was downloaded instead. Open it to print.');
      }
      setDownload({ busy: false, error: '' });
    } catch (err) {
      tab?.close();
      setDownload({ busy: false, error: cleanMessage(err.message) });
    }
  };

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly || !isStudent ? viewer.backTo(studentId) : undefined}
      help="Pick a year to see its results. The PDF is always the year on screen."
    >
      <PageHead
        title={title}
        subtitle={subtitle}
        actions={
          isReady && (
            <>
              <button type="button" className="btn" onClick={printPdf} disabled={download.busy}>
                Print
              </button>
              <button type="button" className="btn pri" onClick={downloadPdf} disabled={download.busy}>
                {download.busy ? 'Preparing PDF…' : 'Download PDF'}
              </button>
            </>
          )
        }
      />

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the transcript</b>
            <span>{cleanMessage(view.error)}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {download.error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not download the PDF</b>
            <span>{download.error}</span>
            <span>The transcript below is still correct.</span>
          </div>
        </div>
      )}

      {view.status === 'empty' && (
        <section className="win" aria-label="Transcript">
          <EmptyState title="No transcript yet">
            {isStudent
              ? 'No results are recorded for you yet. Your transcript appears once your grades are entered.'
              : 'No results are recorded for this student yet. Transcripts appear once grades are entered.'}
          </EmptyState>
        </section>
      )}

      {view.status === 'loading' && years.length === 0 && (
        <p className="px" role="status">
          Loading the transcript
          <span className="cur u-ml-8" />
        </p>
      )}

      {(isReady || (view.status === 'loading' && years.length > 0)) && (
        <section className="win" aria-label={`Transcript ${label}`}>
          <div className="row wrap trn-bar">
            <Dropdown
              id="transcript-year"
              label="Academic year"
              prefix
              anyLabel={null}
              value={String(isReady ? data.year : year)}
              options={years.map((item) => ({ value: String(item), label: yearLabel(item) }))}
              onChange={(value) => selectYear(years.find((item) => String(item) === value) ?? value)}
            />
            {isReady && (
              <span className="mut">
                This year: {totals.hoursPassed} h passed
                {totals.failed + totals.unattended > 0 ? ` · ${totals.failed + totals.unattended} not passed` : ''}
              </span>
            )}
            {isReady && student.gpa != null && (
              <span className="trn-gpa" title="GUC scale, lower is better">
                Cumulative GPA <b>{student.gpa.toFixed(2)}</b>
              </span>
            )}
          </div>

          {view.status === 'loading' && (
            <p className="px trn-in" role="status">
              Loading the transcript
              <span className="cur u-ml-8" />
            </p>
          )}

          {isReady && (
            <div className="trn-paper">
              <div className="trn-head" aria-hidden="true">
                <span>GUC · OFFICE OF THE REGISTRAR</span>
                <span>TRANSCRIPT · {label}</span>
                <span>
                  {[student?.fullName, student?.studentId, student?.major, student?.gpa != null ? `GPA ${student.gpa.toFixed(2)}` : null]
                    .filter(Boolean)
                    .join(' · ')
                    .toUpperCase()}
                </span>
              </div>
              {data.sections.map((section) => {
                const passed = section.rows.filter((row) => row.result === 'passed').reduce((sum, row) => sum + (row.hours || 0), 0);
                const notPassed = section.rows.filter((row) => row.result !== 'passed').length;
                return (
                  <div key={section.season} className="trn-sect">
                    <div className="shd">
                      <h2>{section.title}</h2>
                      <span className="mut">{[`${passed} h passed`, notPassed ? `${notPassed} not passed` : null].filter(Boolean).join(' · ')}</span>
                    </div>
                    <DataTable label={section.title} className="transcript-table" columns={COLUMNS} rows={section.rows} getRowKey={(row) => row.key} />
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
