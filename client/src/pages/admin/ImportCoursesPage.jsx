import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { CSV_COLUMNS, COLUMN_HELP, MAX_FILE_BYTES, SAMPLE_CSV, checkRows, parseCsv, splitServerErrors } from '../../utils/courseImport.js';
import './ImportCoursesPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items) => (items && items.length ? items.join(', ') : '—');

const ROW_COLUMNS = [
  { key: 'row', header: 'Row', width: '64px', render: (r) => r.rowNum },
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.6fr)',
    render: (r) => (
      <>
        {r.input?.courseCode || r.raw.courseCode || '—'}
        <span className="sub">{r.input?.courseName || r.raw.courseName || ''}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hrs', width: '56px', render: (r) => r.raw.creditHours || '—' },
  { key: 'type', header: 'Type', width: '96px', render: (r) => r.input?.courseType || r.raw.courseType || '—' },
  { key: 'major', header: 'Major', width: '96px', render: (r) => list(r.input?.facultyMajor) },
  { key: 'sem', header: 'Sem', width: '56px', render: (r) => r.raw.recommendedSemester || '—' },
  { key: 'season', header: 'Seasons', width: 'minmax(0,1fr)', render: (r) => list(r.input?.offeringSeason) },
  { key: 'prereq', header: 'Prerequisites', width: 'minmax(0,1fr)', render: (r) => list(r.input?.prerequisiteCodes) },
  {
    key: 'check',
    header: 'Check',
    width: 'minmax(0,2.4fr)',
    render: (r) =>
      r.problems.length === 0 ? (
        <span className={`chip ${r.action === 'Update' ? 'blue' : 'green'}`}>{r.action === 'Update' ? 'Updates course' : 'New course'}</span>
      ) : (
        <span className="ci-problems">
          <span className="chip red">{plural(r.problems.length, 'problem', 'problems')}</span>
          {r.problems.map((p) => (
            <span key={p} className="sub">
              {p}
            </span>
          ))}
        </span>
      )
  }
];

function downloadSample() {
  const url = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'courses-sample.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Administrator "Import courses" (req 128): add or update many catalogue courses from one CSV file.
// The file is checked here row by row with the server's rules (utils/courseImport.js) before anything is sent.
// New course codes are created and existing ones updated; if any row is wrong nothing is imported, here or on
// the server (POST /api/courses/import runs everything in one transaction).
export default function ImportCoursesPage() {
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const summaryRef = useRef(null);
  const [catalogue, setCatalogue] = useState({ status: 'loading', courses: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [file, setFile] = useState(null); // { name, text }
  const [fileError, setFileError] = useState('');
  const [submit, setSubmit] = useState({ status: 'idle', errors: [] });

  useEffect(() => {
    const controller = new AbortController();
    setCatalogue({ status: 'loading', courses: [], error: '' });
    coursesApi
      .list({ signal: controller.signal })
      .then((courses) => setCatalogue({ status: 'ready', courses: courses || [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setCatalogue({ status: 'error', courses: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const checked = useMemo(() => (file && catalogue.status === 'ready' ? checkRows(parseCsv(file.text), catalogue.courses) : null), [file, catalogue]);
  const rows = checked?.rows || [];
  const badRows = rows.filter((r) => r.problems.length > 0);
  const newCount = rows.filter((r) => r.problems.length === 0 && r.action === 'New').length;
  const updateCount = rows.filter((r) => r.problems.length === 0 && r.action === 'Update').length;
  const ready = Boolean(checked) && checked.fileProblems.length === 0 && badRows.length === 0 && rows.length > 0;
  const summaryMessages = checked
    ? [
        ...checked.fileProblems,
        ...badRows.map((r) =>
          r.problems.length === 1 ? `Row ${r.rowNum}: ${r.problems[0]}` : `Row ${r.rowNum}: ${r.problems.length} problems, listed in the table below.`
        ),
        ...submit.errors
      ]
    : submit.errors;

  // Show the problems as soon as a file with problems is checked, and after a failed import.
  useEffect(() => {
    if (summaryMessages.length > 0) requestAnimationFrame(() => summaryRef.current?.focus());
  }, [file, submit.errors]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseFile = (event) => {
    const chosen = event.target.files?.[0];
    setSubmit({ status: 'idle', errors: [] });
    setFile(null);
    setFileError('');
    if (!chosen) return;
    if (!/\.csv$/i.test(chosen.name)) {
      setFileError('Choose a .csv file. In Excel, use File → Save As → CSV.');
      return;
    }
    if (chosen.size > MAX_FILE_BYTES) {
      setFileError('This file is larger than 1 MB. Split it into smaller files and import them one by one.');
      return;
    }
    chosen
      .text()
      .then((text) => setFile({ name: chosen.name, text }))
      .catch(() => setFileError('Could not read this file. Try saving it again as CSV.'));
  };

  const chooseAnother = () => {
    setFile(null);
    setSubmit({ status: 'idle', errors: [] });
    if (fileRef.current) {
      fileRef.current.value = '';
      fileRef.current.focus();
    }
  };

  const importFile = async () => {
    if (!ready || submit.status === 'saving') return;
    setSubmit({ status: 'saving', errors: [] });
    try {
      const result = await coursesApi.importCsv(file.text);
      const created = result?.created ?? newCount;
      const updated = result?.updated ?? updateCount;
      navigate('/admin/courses', {
        state: { toast: `Imported ${plural(created + updated, 'course', 'courses')}: ${created} new, ${updated} updated.` }
      });
    } catch (err) {
      setSubmit({ status: 'idle', errors: err.status === 400 ? splitServerErrors(err.message) : [err.message] });
    }
  };

  return (
    <Shell
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE', 'IMPORT_CSV']}
      backTo="/admin/courses"
      tip="Check every row before importing. If any row has a problem, nothing is imported until you fix the file."
      keybar={[
        { label: 'FILE', value: file ? file.name : 'None' },
        { label: 'ROWS', value: checked ? `${rows.length}` : '–' },
        { label: 'PROBLEMS', value: checked ? `${checked.fileProblems.length + badRows.length}` : '–' }
      ]}
    >
      <PageHead
        title="Import courses"
        subtitle="Add or update many courses at once from a CSV file. Existing course codes are updated, new ones are created."
      />

      {catalogue.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the course catalogue</b>
            <span>{catalogue.error} Your file is checked against the catalogue, so it cannot be checked until it loads.</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <Window title="1 · Choose a CSV file" icon="file" bodyClassName="win-b col ci-choose">
        <div className={`field ${fileError ? 'err' : ''}`.trim()}>
          <label htmlFor="ci-file">CSV file</label>
          <input
            ref={fileRef}
            id="ci-file"
            type="file"
            accept=".csv,text/csv"
            onChange={chooseFile}
            aria-invalid={!!fileError}
            aria-describedby={fileError ? 'ci-file-help ci-file-err' : 'ci-file-help'}
          />
          <span id="ci-file-help" className="help">
            The first row must hold the column names below, in any order. Separate several values in one cell with ;
          </span>
          {fileError && (
            <span id="ci-file-err" className="msg-err">
              <i className="ic ic-warn" aria-hidden="true" />
              {fileError}
            </span>
          )}
        </div>
        <div>
          <button type="button" className="btn sm" onClick={downloadSample}>
            <i className="ic ic-down" aria-hidden="true" />
            Download a sample CSV
          </button>
        </div>
        <dl className="dl ci-columns">
          {CSV_COLUMNS.map((name) => (
            <ColumnHelp key={name} name={name} />
          ))}
        </dl>
      </Window>

      {file && catalogue.status === 'loading' && (
        <Window title="2 · Check the rows" icon="list">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {checked && (
        <Window
          title={`2 · Check the rows · ${file.name}`}
          icon="list"
          bodyClassName="win-b col ci-check"
          footer={
            <>
              <button type="button" className="btn" onClick={chooseAnother}>
                Choose another file
              </button>
              <span className="sp" />
              <button type="button" className="btn pri" onClick={importFile} disabled={!ready || submit.status === 'saving'}>
                <i className="ic ic-check" aria-hidden="true" />
                {submit.status === 'saving' ? 'Importing…' : ready ? `Import ${plural(rows.length, 'course', 'courses')}` : 'Fix the file to import'}
              </button>
            </>
          }
        >
          <ErrorSummary
            ref={summaryRef}
            title={submit.errors.length ? 'The server did not import the file' : 'Nothing will be imported until these are fixed'}
            messages={summaryMessages}
          />
          {ready && submit.errors.length === 0 && (
            <div className="alert ok" role="status">
              <i className="ic ic-check lg" aria-hidden="true" />
              <span>
                Every row is fine: {plural(newCount, 'new course', 'new courses')} and {plural(updateCount, 'update', 'updates')} to existing courses.
              </span>
            </div>
          )}
          {rows.length > 0 && (
            <>
              <div className="row wrap ci-counts" aria-label="Rows by result">
                <span className="chip">{plural(rows.length, 'row', 'rows')}</span>
                <span className="chip green">{newCount} new</span>
                <span className="chip blue">{updateCount} updates</span>
                <span className={`chip ${badRows.length ? 'red' : ''}`.trim()}>
                  {plural(badRows.length, 'row with problems', 'rows with problems')}
                </span>
              </div>
              <DataTable label={`Rows of ${file.name}`} className="ci-table" columns={ROW_COLUMNS} rows={rows} getRowKey={(r) => String(r.rowNum)} />
            </>
          )}
        </Window>
      )}
    </Shell>
  );
}

function ColumnHelp({ name }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{COLUMN_HELP[name]}</dd>
    </>
  );
}
