import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { transcriptApi } from '../../services/transcriptApi.js';
import { attendedYearsOf, normalizeTranscript, readYearParam, yearLabel } from '../../utils/transcript.js';
import { saveFile } from '../../utils/saveFile.js';
import StudentRecordTabs from '../../components/StudentRecordTabs.jsx';
import './TranscriptPage.css';

const VIEWERS = {
  advisingStudent: {
    path: ['ADVISING_STUDENT', 'ACADEMIC_HISTORY', 'TRANSCRIPT'],
    backTo: () => '/advising/history'
  },
  advisor: {
    path: ['ADVISOR', 'ADVISING_STUDENTS', 'TRANSCRIPT'],
    backTo: (id) => `/advisor/students/${id}`
  },
  coordinator: {
    path: ['COORDINATOR', 'PEOPLE', 'TRANSCRIPT'],
    backTo: (id) => `/coordinator/people/${id}`
  }
};

const COLUMNS = [
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0, 1.6fr)',
    render: (row) => (
      <>
        <b style={{ fontWeight: 400 }}>{row.code}</b>
        <span className="sub">{row.name}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '100px', render: (row) => row.hours ?? '—' },
  { key: 'grade', header: 'Grade', width: '120px', render: (row) => <span className="transcript-grade">{row.grade}</span> },
  { key: 'result', header: 'Result', width: '220px', render: (row) => <span className={`chip ${row.tone}`}>{row.resultText}</span> }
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
  const studentId = isStudent ? user?.id ?? user?._id : params.studentId;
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
  const show = (value) => (isReady ? value : '–');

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
      setDownload({ busy: false, error: err.message });
    }
  };

  const title = !isStudent && student?.fullName ? `Transcript · ${student.fullName}` : 'Transcript';
  const subtitle = isStudent
    ? 'Your results for one academic year, makeups included.'
    : student
      ? [student.studentId, student.major, 'results of one academic year'].filter(Boolean).join(' · ')
      : 'Results of one academic year for an advising student.';

  return (
    <Shell
      path={viewer.path}
      backTo={openedDirectly ? viewer.backTo(studentId) : undefined}
      tip="Pick a year to see its results. The PDF is always the year on screen."
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] },
        { label: 'STUDENT', value: student ? [student.fullName, student.studentId].filter(Boolean).join(' · ') : '–' },
        { label: 'YEAR', value: label || '–' }
      ]}
    >
      <PageHead
        title={title}
        subtitle={subtitle}
        actions={
          isReady && (
            <button type="button" className="btn pri" onClick={downloadPdf} disabled={download.busy}>
              <i className="ic ic-disk" aria-hidden="true" />
              {download.busy ? 'Preparing PDF…' : `Download ${label} PDF`}
            </button>
          )
        }
      />
      {!isStudent && <StudentRecordTabs studentId={studentId} current="transcript" isAdvising />}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the transcript</b>
            <span>{view.error}</span>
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
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not download the PDF</b>
            <span>{download.error}</span>
            <span>The transcript below is still correct.</span>
          </div>
        </div>
      )}

      {view.status === 'empty' && (
        <Window title="TRANSCRIPT.DB" icon="file">
          <div className="col transcript-state">
            <Floppy size={96} />
            <b className="px" style={{ fontSize: 13 }}>No transcript yet</b>
            <span style={{ maxWidth: 520 }}>
              {isStudent
                ? 'No results are recorded for you yet. Your transcript appears once your grades are entered.'
                : 'No results are recorded for this student yet. Transcripts appear once grades are entered.'}
            </span>
          </div>
        </Window>
      )}

      {(isReady || (view.status === 'loading' && years.length > 0)) && (
        <>
          <div className="g4">
            <div className="kpi">
              <span>Academic year</span>
              <b>{label || '–'}</b>
              <small>{isReady ? data.sections.map((section) => section.season).join(' · ') : ''}</small>
            </div>
            <div className="kpi">
              <span>Results</span>
              <b>{show(totals?.results)}</b>
              <small>Courses and makeups this year</small>
            </div>
            <div className="kpi">
              <span>Credit hours passed</span>
              <b>{show(totals?.hoursPassed)}</b>
              <small>{isReady ? `${totals.passed} of ${totals.results} results passed` : ''}</small>
            </div>
            <div className="kpi">
              <span>Not passed</span>
              <b>{show(isReady ? totals.failed + totals.unattended : 0)}</b>
              <small>{isReady ? `${totals.failed} failed · ${totals.unattended} unattended` : ''}</small>
            </div>
          </div>

          <div className="tabs transcript-tabs" role="tablist" aria-label="Attended academic years">
            {years.map((item) => {
              const selected = item === (isReady ? data.year : year);
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`tab ${selected ? 'on' : ''}`.trim()}
                  onClick={() => selectYear(item)}
                >
                  <i className="ic ic-cal" aria-hidden="true" />
                  {yearLabel(item)}
                </button>
              );
            })}
          </div>
        </>
      )}

      {view.status === 'loading' && (
        <Window title="TRANSCRIPT.DB" icon="file">
          <div className="col transcript-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading the transcript
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {isReady && (
        <Window
          title={`TRANSCRIPT_${fileYear(data.year)}.DB`}
          icon="file"
          bodyClassName="win-b col transcript-sections"
          footer={
            <>
              <span aria-live="polite">
                {totals.results} {totals.results === 1 ? 'result' : 'results'} in {label}
              </span>
              <span className="sp" />
              <span className="mut">FA means the course was unattended</span>
            </>
          }
        >
          {data.sections.map((section) => (
            <div key={section.season} className="col transcript-section">
              <span className="lbl">
                {section.title}
                <b>{section.rows.length}</b>
              </span>
              <DataTable
                label={section.title}
                className="transcript-table"
                columns={COLUMNS}
                rows={section.rows}
                getRowKey={(row) => row.key}
              />
            </div>
          ))}
        </Window>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}