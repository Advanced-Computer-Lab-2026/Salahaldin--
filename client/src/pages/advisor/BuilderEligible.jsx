import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import BuilderBlock from './BuilderBlock.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { keepTerm, normalizeDraft, normalizeEligible } from '../../utils/draftSchedule.js';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export default function BuilderEligible({ studentId, draft, termLabel, name, canChange, mandatoryReady, remaining, refreshKey, onChanged, requestTo }) {
  const [view, setView] = useState({ status: 'loading', courses: [], error: '' });
  const [retryKey, setRetryKey] = useState(0);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setView((current) => ({ ...current, status: current.courses.length ? 'refreshing' : 'loading', error: '' }));
    draftSchedulesApi
      .eligible(studentId, draft.termId || undefined, { signal: controller.signal })
      .then((data) => setView({ status: 'ready', courses: normalizeEligible(data), error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', courses: [], error: err.message });
      });
    return () => controller.abort();
  }, [studentId, draft.termId, refreshKey, retryKey]);

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? view.courses.filter((course) => `${course.code} ${course.name}`.toLowerCase().includes(needle))
    : view.courses;
  const ready = view.status === 'ready' || view.status === 'refreshing';
  const locked = mandatoryReady === false;

  const add = async (course) => {
    if (!canChange || busyId || locked) return;
    setBusyId(course.id);
    setError('');
    try {
      const next = normalizeDraft(await draftSchedulesApi.addCourse(studentId, draft.termId || undefined, course.id));
      onChanged(keepTerm(draft, next), `${course.code} was added to the draft.`);
    } catch (err) {
      setError(`${course.code}: ${err.message}`);
    } finally {
      setBusyId('');
    }
  };

  const columns = [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(150px, 1.2fr)',
      render: (course) => (
        <>
          <span className="nm">{course.code}</span>
          <span className="sub">{course.name}</span>
        </>
      )
    },
    { key: 'hours', header: 'Hours', width: '70px', render: (course) => course.hours ?? '—' },
    {
      key: 'prerequisites',
      header: 'Prerequisites',
      width: 'minmax(0, 1fr)',
      render: (course) =>
        course.prerequisites.length > 0 ? (
          <span className="row sb-tags">
            {course.prerequisites.map((code) => (
              <span key={code} className="tag">
                {code} ✓
              </span>
            ))}
          </span>
        ) : (
          <span className="mut">None</span>
        )
    },
    {
      key: 'action',
      header: '',
      width: '200px',
      render: (course) => {
        const short = remaining !== null && course.hours !== null ? course.hours - Math.max(remaining, 0) : 0;
        if (short > 0) {
          return (
            <span className="col sb-extra">
              <span className="chip amber">Needs extra hours</span>
              <span className="sub mut">{plural(short, 'more hour', 'more hours')} than remaining</span>
              {requestTo && (
                <Link className="btn sm" to={requestTo}>
                  Request extra hours
                </Link>
              )}
            </span>
          );
        }
        return (
          <button
            type="button"
            className="btn sm"
            onClick={() => add(course)}
            disabled={!canChange || locked || Boolean(busyId)}
            aria-label={`Add ${course.code} to the draft`}
          >
            <i className="ic ic-plus" aria-hidden="true" />
            {busyId === course.id ? 'Adding…' : 'Add'}
          </button>
        );
      }
    }
  ];

  return (
    <BuilderBlock
      id="builder.eligible"
      title="Other eligible courses"
      summary={ready ? (view.courses.length > 0 ? plural(view.courses.length, 'course', 'courses') : 'None') : view.status === 'error' ? 'Not loaded' : 'Loading…'}
      footer={
        <>
          <span aria-live="polite">
            {ready ? (needle ? `${shown.length} of ${plural(view.courses.length, 'eligible course', 'eligible courses')}` : plural(view.courses.length, 'eligible course', 'eligible courses')) : 'Loading…'}
          </span>
          <span className="sp" />
          <span className="mut">
            Published {termLabel || 'this term'} courses {name} hasn't passed, with every prerequisite passed.
          </span>
        </>
      }
    >
      {locked && canChange && (
        <div className="alert warn">
          <i className="ic ic-lock lg" aria-hidden="true" />
          <span>Save the mandatory courses first: other courses can be added once every mandatory course offered this term is in the draft.</span>
        </div>
      )}

      {error && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g6">
            <b className="px">Could not add the course</b>
            <span>{error}</span>
            <span>Nothing was changed.</span>
          </div>
        </div>
      )}

      {view.status === 'loading' && (
        <p className="px sb-wait" role="status">
          Loading the eligible courses
          <span className="cur" />
        </p>
      )}

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col sb-g8">
            <b className="px">Could not load the eligible courses</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setRetryKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {ready && (
        <>
          <div className="sb-search">
            <Field id="sb-eligible-search" label="Search" value={query} placeholder="Course code or name" onChange={(event) => setQuery(event.target.value)} />
          </div>
          <DataTable
            label="Eligible courses"
            className="sb-table"
            columns={columns}
            rows={shown}
            getRowKey={(course) => course.id || course.code}
            loading={view.status === 'refreshing'}
            emptyTitle={needle ? 'No match' : 'No eligible courses'}
            emptyMessage={
              needle
                ? 'No eligible course matches that search.'
                : `No other published ${termLabel || ''} course is open to ${name} right now.`.replace('  ', ' ')
            }
          />
        </>
      )}
    </BuilderBlock>
  );
}
