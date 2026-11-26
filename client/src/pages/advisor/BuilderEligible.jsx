import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/ui/Modal.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { keepTerm, normalizeDraft, normalizeEligible } from '../../utils/draftSchedule.js';


// Req 60: the server answers a refused course with short rules ("At most two core courses may accompany the
// bachelor project", several joined by ". "). Turn each into what it means for this course and what to do instead.
function explainRefusal(message, course, draft) {
  const inDraft = (type) => draft.courses.filter((c) => c.type === type).map((c) => c.code);
  const list = (codes) => (codes.length ? ` (${codes.join(', ')})` : '');
  const lines = String(message || '')
    .split(/\.\s+/)
    .map((rule) => rule.trim().replace(/\.$/, ''))
    .filter(Boolean)
    .map((rule) => {
      if (/only core and humanities/i.test(rule)) return 'Electives are not allowed with the project.';
      if (/at most two core/i.test(rule)) return `Already 2 core courses${list(inDraft('Core'))}: the maximum.`;
      if (/at most two humanities/i.test(rule)) return `Already 2 humanities${list(inDraft('Huma'))}: the maximum.`;
      if (/at most four courses/i.test(rule)) return 'Already 4 courses: the maximum.';
      return /[.!?]$/.test(rule) ? rule : `${rule}.`;
    });
  const project = /bachelor project/i.test(message);
  return { title: project ? `${course.code} can't go with the bachelor project` : `Could not add ${course.code}`, lines };
}

export default function EligibleWindow({ studentId, draft, termLabel, name, canChange, mandatoryReady, remaining, allowed, refreshKey, onChanged, requestTo, onClose }) {
  const [view, setView] = useState({ status: 'loading', courses: [], error: '' });
  const [retryKey, setRetryKey] = useState(0);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState(null);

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
    setError(null);
    try {
      const next = normalizeDraft(await draftSchedulesApi.addCourse(studentId, draft.termId || undefined, course.id));
      onChanged(keepTerm(draft, next), `${course.code} was added to the draft.`);
    } catch (err) {
      setError(explainRefusal(err.message, course, draft));
    } finally {
      setBusyId('');
    }
  };

  const columns = [
    {
      key: 'course',
      header: 'Course',
      width: 'minmax(150px, 1.2fr)',
      render: (course) => {
        const short = remaining !== null && course.hours !== null ? course.hours - Math.max(remaining, 0) : 0;
        return (
          <>
            <span className="nm">{course.code}</span>
            <span className="sub">{course.name}</span>
            {short > 0 && (
              <span className="sbx-needx">
                <i className="ic ic-warn" aria-hidden="true" />
                {short} h over what is left
              </span>
            )}
          </>
        );
      }
    },
    { key: 'hours', header: 'Hours', width: '70px', align: 'right', render: (course) => course.hours ?? '—' },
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
      width: '190px',
      render: (course) => {
        const short = remaining !== null && course.hours !== null ? course.hours - Math.max(remaining, 0) : 0;
        if (short > 0) {
          return (
            <span className="sbx-aeact">
              {requestTo ? (
                <Link className="btn sm" to={requestTo}>
                  Request extra hours →
                </Link>
              ) : (
                <span className="mut">Needs extra hours</span>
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
    <Modal title="Add an eligible course" icon="plus" onClose={onClose} className="sbx-wide">
      <p className="sbx-m0">
        Courses {name} can take this term: prerequisites passed and offered in {termLabel || 'this term'}.{' '}
        {remaining !== null && allowed != null && (
          <b className="sbx-n">
            {Math.max(remaining, 0)} of {name}'s {allowed} hours are left.
          </b>
        )}{' '}
        A course that needs more asks for extra hours instead.
      </p>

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
            <b className="px">{error.title}</b>
            {error.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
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
          <label className="srchw sbx-srch">
            <i className="ic ic-search" aria-hidden="true" />
            <input className="srchin" type="search" aria-label="Search eligible courses" placeholder="Search by course code or name" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <DataTable
            label="Eligible courses"
            className="sb-table"
            columns={columns}
            rows={shown}
            getRowKey={(course) => course.id || course.code}
            loading={view.status === 'refreshing'}
            emptyTitle={needle ? 'No match' : 'No eligible courses'}
            emptyMessage={needle ? `No eligible course matches “${query.trim()}”.` : `No other published ${termLabel || ''} course is open to ${name} right now.`.replace('  ', ' ')}
          />
        </>
      )}
      <div className="row sbx-end">
        <button type="button" className="btn" onClick={onClose} data-autofocus>
          Done
        </button>
      </div>
    </Modal>
  );
}
