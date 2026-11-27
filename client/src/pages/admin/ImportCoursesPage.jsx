import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import StepHead from '../../components/ui/StepHead.jsx';
import FloppyFace, { S3State } from '../../components/s3/FloppyFace.jsx';
import useFitRows from '../../components/s3/useFitRows.js';
import '../../components/s3/s3.css';
import './ImportCoursesPage.css';
import { coursesApi } from '../../services/coursesApi.js';
import { CSV_COLUMNS, COLUMN_HELP, MAX_FILE_BYTES, SAMPLE_CSV, checkRows, parseCsv, splitServerErrors } from '../../utils/courseImport.js';

const STEPS = ['Choose a file', 'Check the rows', 'Done'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items) => (items && items.length ? items.join(', ') : '');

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
  const rowsRef = useRef(null);
  const summaryRef = useRef(null);
  const [catalogue, setCatalogue] = useState({ status: 'loading', courses: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [tried, setTried] = useState(false);
  const [foldCols, setFoldCols] = useState(false);
  const [submit, setSubmit] = useState({ status: 'idle', errors: [] });
  const [result, setResult] = useState(null);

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

  useFitRows(rowsRef, [rows, step]);

  const chooseFile = (event) => {
    const chosen = event.target.files?.[0];
    setSubmit({ status: 'idle', errors: [] });
    setTried(false);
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

  const restart = () => {
    setStep(0);
    setFile(null);
    setTried(false);
    setResult(null);
    setSubmit({ status: 'idle', errors: [] });
    if (fileRef.current) fileRef.current.value = '';
  };

  /* Step 1 → 2: a file that can't be read at all stays on step 1 with its reason. */
  const fileLevelProblem = checked && rows.length === 0 ? checked.fileProblems[0] : '';
  const next = () => {
    setTried(true);
    if (!file || fileError || fileLevelProblem || catalogue.status !== 'ready') {
      setTimeout(() => document.getElementById('ci-pick-btn')?.focus(), 0);
      return;
    }
    setTried(false);
    setStep(1);
  };

  const importFile = async () => {
    if (submit.status === 'saving') return;
    setTried(true);
    if (!ready) {
      setTimeout(() => document.querySelector('.ci-bad')?.scrollIntoView({ block: 'nearest' }), 0);
      return;
    }
    setSubmit({ status: 'saving', errors: [] });
    try {
      const res = await coursesApi.importCsv(file.text);
      setResult({ created: res?.created ?? newCount, updated: res?.updated ?? updateCount });
      setSubmit({ status: 'idle', errors: [] });
      setStep(2);
    } catch (err) {
      setSubmit({ status: 'idle', errors: err.status === 400 ? splitServerErrors(err.message) : [err.message] });
      setTimeout(() => summaryRef.current?.focus(), 0);
    }
  };

  let stepWhy = '';
  if (step === 0 && tried) {
    if (catalogue.status === 'loading') stepWhy = 'The catalogue is still loading. Try again in a moment.';
    else if (catalogue.status === 'error') stepWhy = 'The catalogue could not load, so the file can’t be checked.';
    else if (!file && !fileError) stepWhy = 'Choose a CSV file first.';
    else if (fileError || fileLevelProblem) stepWhy = 'Choose a file that can be read.';
  }
  if (step === 1 && tried && !ready) {
    stepWhy = badRows.length
      ? `Fix the ${badRows.length === 1 ? `problem in row ${badRows[0].rowNum}` : `${badRows.length} problem rows`} first. Nothing is imported while a row has a problem.`
      : 'Fix the file first. Nothing is imported while the file has a problem.';
  }

  const why = stepWhy && (
    <span className="why" id="ci-why">
      <i className="ic ic-warn" aria-hidden="true" />
      {stepWhy}
    </span>
  );

  return (
    <Shell path={['ADMINISTRATOR', 'COURSE_CATALOGUE', 'IMPORT_CSV']} backTo="/admin/courses" help="Check every row before importing. If any row has a problem, nothing is imported until you fix the file.">
      <div className="s3">
        <PageHead
          title="Import courses"
          subtitle="Add or update many courses at once from a CSV file. Existing course codes are updated, new ones are created. If any row has a problem, nothing is imported."
        />

        {catalogue.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            }
          >
            The course catalogue could not load. {catalogue.error} Your file is checked against it, so it can’t be checked until it loads.
          </S3State>
        )}

        <section className="win ci-win" aria-labelledby="ci-step-title">
          <div className="win-b col ci-body">
          <StepHead
            at={step}
            total={STEPS.length}
            title={STEPS[step]}
            titleId="ci-step-title"
            summary={
              step === 0
                ? file
                  ? `Chosen: ${file.name}`
                  : 'A .csv file with one course per row.'
                : step === 1
                  ? file
                    ? `${file.name} · ${plural(rows.length, 'row', 'rows')}`
                    : ''
                  : 'The catalogue now has these courses.'
            }
          />

          {step === 0 && (
            <div className="ci-pick-grid">
              <div className="col ci-acts">
                <input ref={fileRef} type="file" id="ci-file" accept=".csv,text/csv" className="vh" onChange={chooseFile} aria-describedby="ci-file-name" />
                <button type="button" id="ci-pick-btn" className="btn pri" onClick={() => fileRef.current?.click()}>
                  <i className="ic ic-file" aria-hidden="true" />
                  {file ? 'Upload another CSV…' : 'Upload CSV…'}
                </button>
                <span className="vh" id="ci-file-name">
                  {file ? file.name : 'No file chosen'}
                </span>
                <button type="button" className="btn" onClick={downloadSample}>
                  <i className="ic ic-dn" aria-hidden="true" />
                  Download a sample CSV
                </button>
                {(fileError || fileLevelProblem) && (
                  <span className="msg-err" role="alert">
                    <i className="ic ic-warn" aria-hidden="true" />
                    {fileError || fileLevelProblem}
                  </span>
                )}
              </div>
              <div className="col ci-format">
                <button type="button" className="fold-bar" aria-expanded={foldCols} aria-controls="ci-cols" onClick={() => setFoldCols((v) => !v)}>
                  <span className="box" aria-hidden="true">
                    {foldCols ? '−' : '+'}
                  </span>
                  {foldCols ? 'Hide the format' : `The format: ${CSV_COLUMNS.length} columns, in this order`}
                </button>
                {foldCols && (
                  <dl className="ci-cols" id="ci-cols">
                    {CSV_COLUMNS.map((name) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd>{COLUMN_HELP[name]}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </div>
          )}

          {step === 1 && checked && (
            <>
              <ErrorSummary
                ref={summaryRef}
                title={submit.errors.length ? 'The server did not import the file' : 'Nothing will be imported until this is fixed'}
                messages={[...checked.fileProblems, ...submit.errors]}
              />
              <div className="ci-sum">
                <span>
                  <b>{file.name}</b> · {plural(rows.length, 'row', 'rows')}
                </span>
                <span className="chip green">{newCount} new</span>
                <span className="chip blue">{updateCount} update</span>
                <span className={`chip ${badRows.length ? 'red' : ''}`.trim()}>{plural(badRows.length, 'problem', 'problems')}</span>
              </div>
              <div className="tbl tt ci">
                <div className="th" role="row">
                  <span>Row</span>
                  <span>Course</span>
                  <span>Hours</span>
                  <span>Type · major · semester</span>
                  <span>Seasons</span>
                  <span>Prerequisites</span>
                  <span>Check</span>
                </div>
                <div className="tt-body" ref={rowsRef} tabIndex={0} role="region" aria-label="Rows in the file, scrolls">
                  {rows.map((r) => {
                    const bad = r.problems.length > 0;
                    const typeLine = [r.input?.courseType || r.raw.courseType, list(r.input?.facultyMajor) || r.raw.facultyMajor, r.raw.recommendedSemester].filter(Boolean).join(' · ');
                    return (
                      <div className={`tr${bad ? ' ci-bad' : ''}`} key={r.rowNum}>
                        <div className="tt-dl c-n">
                          <span className="tt-k">Row</span>
                          {r.rowNum}
                        </div>
                        <div className="tt-nm">
                          <b>{r.input?.courseCode || r.raw.courseCode || '—'}</b>
                          <span>{r.input?.courseName || r.raw.courseName || ''}</span>
                        </div>
                        <div className="tt-dl c-h">
                          <span className="tt-k">Hours</span>
                          {r.raw.creditHours || '—'}
                        </div>
                        <div className="tt-dl c-t">
                          <span className="tt-k">Type · major · semester</span>
                          {typeLine || '—'}
                        </div>
                        <div className="tt-dl c-s">
                          <span className="tt-k">Seasons</span>
                          {list(r.input?.offeringSeason) || '—'}
                        </div>
                        <div className="tt-dl c-p">
                          <span className="tt-k">Prerequisites</span>
                          {list(r.input?.prerequisiteCodes) || <span>None</span>}
                        </div>
                        <div className="c-c">
                          {bad ? <span className="chip red">Problem</span> : <span className={`chip ${r.action === 'New' ? 'green' : 'blue'}`}>{r.action}</span>}
                        </div>
                        {bad && (
                          <div className="ci-why">
                            <i className="ic ic-warn" aria-hidden="true" />
                            Row {r.rowNum}: {r.problems.join('; ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && result && (
            <div className="tf-sec ci-done-sec">
              <div className="col ci-done" role="status">
                <FloppyFace mood="happy" size={72} />
                <span className="chip green">{plural(result.created + result.updated, 'course', 'courses')} imported</span>
                <p>
                  {result.created} new, {result.updated} updated.
                </p>
              </div>
            </div>
          )}
          <div className="step-nav">
          {step === 0 && (
            <>
              <button type="button" className="btn" disabled aria-label="Back">
                <i className="ic ic-left" aria-hidden="true" />
                Back
              </button>
              <span className="sp" />
              {why}
              <button type="button" className="btn pri" onClick={next} aria-describedby={stepWhy ? 'ci-why' : undefined}>
                Next
                <i className="ic ic-left step-flip" aria-hidden="true" />
              </button>
            </>
          )}
          {step === 1 && (
            <>
              <button type="button" className="btn" onClick={() => setStep(0)}>
                <i className="ic ic-left" aria-hidden="true" />
                Back
              </button>
              <span className="sp" />
              {why}
              <button type="button" className="btn pri" onClick={importFile} aria-describedby={stepWhy ? 'ci-why' : undefined}>
                <i className="ic ic-check" aria-hidden="true" />
                {submit.status === 'saving' ? 'Importing…' : `Import ${plural(rows.length, 'course', 'courses')}`}
              </button>
            </>
          )}
          {step === 2 && (
            <>
              <button type="button" className="btn" onClick={restart}>
                Import another file
              </button>
              <span className="sp" />
              <button type="button" className="btn pri" onClick={() => navigate('/admin/courses')}>
                Go to the catalogue
              </button>
            </>
          )}
          </div>
          </div>
        </section>
      </div>
    </Shell>
  );
}
