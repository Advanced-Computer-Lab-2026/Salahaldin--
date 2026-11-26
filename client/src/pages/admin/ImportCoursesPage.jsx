import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cleanMessage } from '../../utils/cleanMessage.js';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { coursesApi } from '../../services/coursesApi.js';
import { CSV_COLUMNS, COLUMN_HELP, MAX_FILE_BYTES, SAMPLE_CSV, checkRows, parseCsv, splitServerErrors } from '../../utils/courseImport.js';
import './ImportCoursesPage.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const joined = (items) => (items && items.length ? items.join('; ') : 'None');

const ROW_COLUMNS = [
  { key: 'row', header: 'Row', width: '56px', align: 'right', render: (r) => r.rowNum },
  {
    key: 'course',
    header: 'Course',
    width: 'minmax(0,1.3fr)',
    render: (r) => (
      <>
        <span className="nm">{r.input?.courseCode || r.raw.courseCode || '—'}</span>
        <span className="sub">{r.input?.courseName || r.raw.courseName || ''}</span>
      </>
    )
  },
  { key: 'hours', header: 'Hours', width: '72px', align: 'right', render: (r) => r.raw.creditHours || '—' },
  {
    key: 'type',
    header: 'Type · major · semester',
    width: 'minmax(0,1.2fr)',
    render: (r) => [r.input?.courseType || r.raw.courseType || '—', joined(r.input?.facultyMajor), r.raw.recommendedSemester || '—'].join(' · ')
  },
  { key: 'season', header: 'Seasons', width: 'minmax(0,1fr)', render: (r) => joined(r.input?.offeringSeason) },
  { key: 'prereq', header: 'Prerequisites', width: 'minmax(0,1fr)', render: (r) => joined(r.input?.prerequisiteCodes) },
  {
    key: 'check',
    header: 'Check',
    width: 'minmax(0,1.6fr)',
    render: (r) =>
      r.problems.length === 0 ? (
        <span className="ci-ok">{r.action === 'Update' ? 'Updates the existing course' : 'New course'}</span>
      ) : (
        <span className="ci-bad">
          {r.problems.map((p) => (
            <span key={p}>Problem: {p}</span>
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

export default function ImportCoursesPage() {
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [catalogue, setCatalogue] = useState({ status: 'loading', courses: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [file, setFile] = useState(null);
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

  const problemCount = (checked?.fileProblems.length || 0) + badRows.reduce((n, r) => n + r.problems.length, 0);
  const why = !file
    ? 'Choose a CSV file first'
    : catalogue.status !== 'ready'
      ? 'Checking the file against the catalogue'
      : rows.length === 0
        ? 'The file has no course rows'
        : !ready
          ? `Fix ${plural(problemCount, 'problem', 'problems')} in the file first`
          : '';

  return (
    <Shell
      path={['ADMINISTRATOR', 'COURSE_CATALOGUE', 'IMPORT_CSV']}
      backTo="/admin/courses"
      help="Check every row before importing. If any row has a problem, nothing is imported until you fix the file."
    >
      <PageHead
        title="Import courses from CSV"
        subtitle="Existing course codes are updated, new ones are created. If any row has a problem, nothing is imported."
        actions={
          <button type="button" className="btn" onClick={downloadSample}>
            Sample CSV
          </button>
        }
      />

      {catalogue.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the course catalogue</b>
            <span>{cleanMessage(catalogue.error)} Your file is checked against the catalogue, so it cannot be checked until it loads.</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="win ci-win" aria-label="Import courses">
        <input ref={fileRef} id="ci-file" className="ci-hide" type="file" accept=".csv,text/csv" onChange={chooseFile} aria-label="CSV file" />
        {file ? (
          <div className="rescap ci-cap">
            <b>
              {file.name} · {plural(rows.length, 'row', 'rows')} · {plural(problemCount, 'problem', 'problems')}
            </b>
            <button type="button" className="btn sm" onClick={chooseAnother}>
              Choose another file…
            </button>
          </div>
        ) : (
          <div className="ci-pick">
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
              Choose a CSV file…
            </button>
            {fileError && (
              <span className="msg-err">
                <i className="ic ic-warn" aria-hidden="true" />
                {fileError}
              </span>
            )}
            <dl className="dl ci-columns">
              {CSV_COLUMNS.map((name) => (
                <ColumnHelp key={name} name={name} />
              ))}
            </dl>
            <span className="help">The first row must hold these column names, in any order. Separate several values in one cell with ;</span>
          </div>
        )}
        {file && catalogue.status === 'loading' && (
          <p className="px ci-in" role="status">
            Loading
            <span className="cur" />
          </p>
        )}
        {checked && (checked.fileProblems.length > 0 || submit.errors.length > 0) && (
          <div className="alert ci-in" role="alert">
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col u-gap-4">
              <b className="px">{submit.errors.length ? 'The server did not import the file' : 'The file has a problem'}</b>
              {[...checked.fileProblems, ...submit.errors].map((m) => (
                <span key={m}>{cleanMessage(m)}</span>
              ))}
            </div>
          </div>
        )}
        {rows.length > 0 && (
          <DataTable
            label={`Rows of ${file.name}`}
            className="ci-table"
            columns={ROW_COLUMNS}
            rows={rows}
            getRowKey={(r) => String(r.rowNum)}
            isRowOff={(r) => r.problems.length > 0}
          />
        )}
        <div className="ci-foot">
          {why && (
            <span className="why">
              <i className="ic ic-warn" aria-hidden="true" />
              {why}
            </span>
          )}
          <span className="sp" />
          <Link className="btn" to="/admin/courses">
            Cancel
          </Link>
          <button type="button" className="btn pri" onClick={importFile} disabled={!ready || submit.status === 'saving'}>
            {submit.status === 'saving' ? 'Importing…' : `Import ${plural(rows.length, 'course', 'courses')}`}
          </button>
        </div>
      </section>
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
