import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar from '../../components/s3/ListToolbar.jsx';
import Pager from '../../components/s3/Pager.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './ExamPeriodsPage.css';
import { examPeriodsApi } from '../../services/examPeriodsApi.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { getRoleKey } from '../../config/navigation.js';
import { STATUS_CHIP, examDays, periodName } from '../../utils/examPeriods.js';
import { formatDate } from '../../utils/formatDate.js';

// Exam timetabling, screen 2 (Coordinator): every term's Midterm and Final exam periods. Search, filter by term and
// status, page; open a period to see its timetable (screen 3), where Edit changes it. The list lives in the address.
// Only the Coordinator creates and changes periods; the Administrator gets the same list read-only at /admin/exams/periods.
//   /coordinator/exams   ·   new: /coordinator/exams/new   ·   edit: /coordinator/exams/:periodId/edit

const FILTER_KEYS = ['search', 'status', 'term'];
const STATUS_VIEWS = [
  { value: '', label: 'All' },
  { value: 'Draft', label: 'Draft' },
  { value: 'Generated', label: 'Generated' },
  { value: 'Published', label: 'Published' }
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const dateRange = (p) => `${formatDate(`${p.startDate}T00:00:00.000Z`)} – ${formatDate(`${p.endDate}T00:00:00.000Z`)}`;

// Coordinator: the periods to manage. Administrator: the same list, read-only, leading to each timetable.
const VIEWERS = {
  coordinator: { segment: 'COORDINATOR', base: '/coordinator/exams', canManage: true },
  administrator: { segment: 'ADMINISTRATOR', base: '/admin/exams/periods', canManage: false }
};

export default function ExamPeriodsPage() {
  const { user } = useAuth();
  const viewer = VIEWERS[getRoleKey(user)] || VIEWERS.coordinator;
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const f = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || '']));
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const per = [5, 10, 25, 50].includes(Number(searchParams.get('per'))) ? Number(searchParams.get('per')) : 10;

  // A save or a delete on the form page comes back here with its message.
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state, location.search, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    examPeriodsApi
      .list(undefined, { signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const updateParams = (changes, keepPage = false) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    if (!keepPage) next.delete('page');
    setSearchParams(next, { replace: true });
  };
  const setFilter = (name, value) => updateParams({ [name]: value });
  const clearAll = () => updateParams(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));

  const periods = list.data;
  // The terms that have periods, newest first (the server's order).
  const terms = useMemo(() => {
    const seen = new Map();
    periods.forEach((p) => p.academicTerm?._id && !seen.has(p.academicTerm._id) && seen.set(p.academicTerm._id, p.academicTerm.label));
    return [...seen].map(([id, label]) => ({ id, label }));
  }, [periods]);
  const term = terms.some((t) => t.id === f.term) ? f.term : '';
  const status = STATUS_VIEWS.some((v) => v.value === f.status) ? f.status : '';

  const passes = useCallback(
    (p, skipStatus = false) => {
      const q = f.search.trim().toLowerCase();
      return (
        (!q || periodName(p).toLowerCase().includes(q)) &&
        (!term || p.academicTerm?._id === term) &&
        (skipStatus || !status || p.status === status)
      );
    },
    [f.search, term, status]
  );

  // The server's order: newest term first, Midterm before Final.
  const rows = useMemo(() => periods.filter((p) => passes(p)), [periods, passes]);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * per, cur * per);

  const statusBase = periods.filter((p) => passes(p, true));
  const views = STATUS_VIEWS.map((v) => ({ ...v, count: v.value ? statusBase.filter((p) => p.status === v.value).length : statusBase.length }));

  const chips = [];
  if (f.search.trim()) chips.push({ key: 'search', label: `Search: ${f.search.trim()}` });
  if (term) chips.push({ key: 'term', label: `Term: ${terms.find((t) => t.id === term)?.label}` });

  const loading = list.status === 'loading';

  return (
    <Shell
      path={[viewer.segment, 'EXAMS', viewer.canManage ? 'EXAM_PERIODS' : 'EXAM_TIMETABLES']}
      help={viewer.canManage ? 'Each term has a Midterm and a Final exam period (Summer: Final only). Open a period to see its timetable.' : 'Open a period to see its exam timetable.'}
    >
      <div className="s3">
        <PageHead
          title={viewer.canManage ? 'Exam periods' : 'Exam timetables'}
          subtitle={
            viewer.canManage
              ? "The days and daily sessions each term's midterms and finals are held in. The timetable is generated inside them."
              : "Each term's midterm and final exam timetables."
          }
          actions={
            viewer.canManage && (
              <button type="button" className="btn pri" onClick={() => navigate(`${viewer.base}/new`)}>
                <i className="ic ic-plus" aria-hidden="true" />
                New exam period
              </button>
            )
          }
        />

        <section className="win" aria-labelledby="ep-title">
          <div className="win-t wt">
            <span className="t" id="ep-title">
              Periods
            </span>
          </div>

          {list.status === 'error' ? (
            <S3State
              mood="worried"
              action={
                <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
              }
            >
              The exam periods could not load. {list.error}
            </S3State>
          ) : (
            <>
              <ListToolbar
                searchLabel="Search exam periods by term or kind"
                placeholder="Term or kind, e.g. Winter 2026 or Final"
                query={f.search}
                onQuery={(v) => setFilter('search', v)}
                filterCount={term ? 1 : 0}
                panel={
                  <div className="field">
                    <label htmlFor="ep-term">Term</label>
                    <select id="ep-term" value={term} onChange={(e) => setFilter('term', e.target.value)}>
                      <option value="">Any term</option>
                      {terms.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                }
                views={views}
                view={status}
                onView={(v) => setFilter('status', v)}
                viewsLabel="Show periods"
                chips={chips}
                onClearChip={(key) => setFilter(key, '')}
                onClearAll={clearAll}
              />

              {loading ? (
                <p className="cap" role="status">
                  <span>Loading exam periods…</span>
                </p>
              ) : rows.length === 0 ? (
                periods.length === 0 ? (
                  <S3State title="No exam periods yet">
                    {viewer.canManage
                      ? "Create a term's Midterm or Final period with New exam period, then generate its timetable."
                      : 'The Coordinator has not created any exam period yet.'}
                  </S3State>
                ) : (
                  <S3State
                    title="No matches"
                    action={
                      <button type="button" className="btn" onClick={clearAll}>
                        Clear all
                      </button>
                    }
                  >
                    No exam period matches this search and these filters.
                  </S3State>
                )
              ) : (
                <div className="tbl tt ep">
                  <div className="th" role="row">
                    <span>Period</span>
                    <span>Dates</span>
                    <span>Sessions</span>
                    <span>Exams</span>
                    <span>Status</span>
                    <span />
                  </div>
                  <div className="tt-body">
                    {shown.map((p) => {
                      const days = examDays(p.startDate, p.endDate, p.excludedDates).length;
                      const secondChance = p.sessions.filter((s) => s.kind === 'SecondChance').length;
                      const exams = p.examCounts || {};
                      return (
                        <Link
                          key={p._id}
                          className="tr"
                          to={`${viewer.base}/${p._id}`}
                          state={{ back: `${location.pathname}${location.search}` }}
                          aria-label={`Open ${periodName(p)} exam period (${p.status})`}
                        >
                          <div className="tt-nm">
                            <b>{p.academicTerm?.label}</b>
                            <span>{p.kind} exams</span>
                          </div>
                          <div className="tt-dl ep-dt">
                            <span className="tt-k">Dates</span>
                            {dateRange(p)}
                            <small>
                              {plural(days, 'exam day', 'exam days')}
                              {p.excludedDates.length ? ` · ${plural(p.excludedDates.length, 'holiday', 'holidays')}` : ''}
                            </small>
                          </div>
                          <div className="tt-dl ep-se">
                            <span className="tt-k">Sessions</span>
                            {plural(p.sessions.length - secondChance, 'exam session', 'exam sessions')}
                            {secondChance > 0 && <small>+ {plural(secondChance, 'second-chance', 'second-chance')}</small>}
                          </div>
                          <div className="tt-dl ep-ex">
                            <span className="tt-k">Exams</span>
                            {exams.scheduled ?? 0} of {exams.total ?? 0} placed
                            {exams.unplaced > 0 && <small>{exams.unplaced} unplaced</small>}
                          </div>
                          <div className="ep-st">
                            <span className={`chip ${STATUS_CHIP[p.status] || ''}`.trim()}>{p.status}</span>
                            {p.status === 'Published' && p.revision > 0 && <small>V{p.revision}</small>}
                          </div>
                          <span className="gobox" aria-hidden="true">
                            ›
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}

              {!loading && rows.length > 0 && (
                <Pager
                  total={rows.length}
                  page={cur}
                  per={per}
                  onPage={(n) => updateParams({ page: n > 1 ? String(n) : '' }, true)}
                  onPer={(n) => updateParams({ per: n === 10 ? '' : String(n) })}
                />
              )}
            </>
          )}
        </section>

        <Toast message={toast} onClose={closeToast} />
      </div>
    </Shell>
  );
}
