import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar from '../../components/s3/ListToolbar.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { SortHead, useSort } from '../../components/s3/sortHead.jsx';
import '../../components/s3/s3.css';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { formatDate } from '../../utils/formatDate.js';
import { fuzzyMatch } from '../../utils/s3search.js';
import { SEASONS, daysUntil, termName, termStatus } from '../../utils/academicTerms.js';

const STATUSES = ['Current', 'Upcoming', 'Ended'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const shortDate = (value) => formatDate(value).split(' ').slice(0, 2).join(' ');

function DeadlineCell({ date, label, className }) {
  const n = daysUntil(date);
  return (
    <div className={`tt-dl ${className}`}>
      <span className="tt-k">{label}</span>
      {formatDate(date)}
      {n == null || n < 0 ? (
        <span>Closed</span>
      ) : (
        <span className="op">
          Open{n <= 30 ? ` · ${n === 0 ? 'closes today' : `${n} days left`}` : ''}
        </span>
      )}
    </div>
  );
}

function nextDeadline(terms) {
  let best = null;
  terms.forEach((t) => {
    [
      ['advisingDeadline', 'Advising deadline'],
      ['normalSwapDeadline', 'Swap deadline']
    ].forEach(([key, label]) => {
      const n = daysUntil(t[key]);
      if (n == null || n < 0) return;
      if (best && n === best.n && best.term === t && best.label !== label) best = { ...best, label: 'Advising and swap deadlines' };
      else if (!best || n < best.n) best = { term: t, n, label, date: t[key] };
    });
  });
  return best;
}

function NextBox({ next }) {
  if (!next) return null;
  const parts = formatDate(next.date).split(' ');
  return (
    <div className="nd">
      <span className="stamp" aria-hidden="true">
        <span className="m">{parts[1] || MONTHS[0]}</span>
        <span className="d">{parts[0]}</span>
      </span>
      <span>
        <b>Next: {next.label}</b>
        <br />
        {termName(next.term)} · {formatDate(next.date)} · {next.n === 0 ? 'today' : `in ${next.n} days`}
      </span>
    </div>
  );
}

export default function AcademicTermsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const bodyRef = useRef(null);

  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [season, setSeason] = useState('');
  const [status, setStatus] = useState('');
  const { sort, onSort, sortRows } = useSort('term', 'desc', ['term', 'teaching', 'advising', 'swap']);
  const [toast, setToast] = useState('');
  const [createdId, setCreatedId] = useState(undefined);

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    setCreatedId(location.state.termId);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    academicTermsApi
      .list({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const terms = list.data;

  const base = useMemo(
    () => terms.filter((t) => (!query.trim() || fuzzyMatch(query, termName(t))) && (!season || t.season === season)),
    [terms, query, season]
  );

  const shown = useMemo(() => {
    const time = (d) => (d ? new Date(d).getTime() : 0);
    return sortRows(
      base.filter((t) => !status || termStatus(t).label === status),
      {
        term: (t) => time(t.termStart),
        teaching: (t) => time(t.teachingStart),
        advising: (t) => time(t.advisingDeadline),
        swap: (t) => time(t.normalSwapDeadline),
        status: (t) => STATUSES.indexOf(termStatus(t).label)
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, status, sort]);

  // Pages instead of a scroll box: the shared list footer (Show 5/10/25/50 and the pages).
  const { pageRows, pager } = usePagedRows(shown, { id: 'terms', resetKey: JSON.stringify([query, season, status, sort]) });

  const views = [{ value: '', label: 'All', count: base.length }].concat(
    STATUSES.map((s) => ({ value: s, label: s, count: base.filter((t) => termStatus(t).label === s).length }))
  );

  const chips = [];
  if (query.trim()) chips.push({ key: 'q', label: `Search: ${query.trim()}` });
  if (season) chips.push({ key: 'season', label: `Season: ${season}` });

  const clearAll = () => {
    setQuery('');
    setSeason('');
    setStatus('');
  };
  const clearChip = (key) => {
    if (key === 'q') setQuery('');
    if (key === 'season') setSeason('');
  };

  const closeToast = useCallback(() => setToast(''), []);
  const loading = list.status === 'loading';

  return (
    <Shell
      path={['ADMINISTRATOR', 'ACADEMIC_TERMS']}
      showBack={false}
      help="Create a term before adding its course offerings. Its deadlines decide when students can still make changes."
    >
      <div className="s3">
        <PageHead
          title="Academic terms"
          subtitle="Each term's dates decide when students and advisors can still make changes."
          actions={
            <button type="button" className="btn pri" onClick={() => navigate('/admin/terms/new')}>
              <i className="ic ic-plus" aria-hidden="true" />
              New term
            </button>
          }
          box={<NextBox next={nextDeadline(terms)} />}
        />

        <section className="win" aria-labelledby="tl-title">
          <div className="win-t wt">
            <span className="t" id="tl-title">
              Terms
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
              The terms could not load. {list.error}
            </S3State>
          ) : (
            <>
              <ListToolbar
                searchLabel="Search terms by name"
                placeholder="Search by name, e.g. Winter 2026"
                query={query}
                onQuery={setQuery}
                filterCount={(season ? 1 : 0) + (status ? 1 : 0)}
                panel={
                  <>
                    <div className="field">
                      <label htmlFor="tsea">Season</label>
                      <select id="tsea" value={season} onChange={(e) => setSeason(e.target.value)}>
                        <option value="">Any season</option>
                        {SEASONS.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="tsta">Status</label>
                      <select id="tsta" value={status} onChange={(e) => setStatus(e.target.value)}>
                        <option value="">Any status</option>
                        {STATUSES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </>
                }
                views={views}
                view={status}
                onView={setStatus}
                viewsLabel="Show terms"
                chips={chips}
                onClearChip={clearChip}
                onClearAll={clearAll}
              />

              <div className="cap" aria-live="polite">
                <span>{loading ? 'Loading terms…' : `${shown.length} of ${terms.length} terms`}</span>
              </div>

              {!loading && shown.length === 0 ? (
                terms.length === 0 ? (
                  <S3State mood="asleep">No terms yet. Create the first one with New term.</S3State>
                ) : (
                  <S3State
                    mood="asleep"
                    action={
                      <button type="button" className="btn" onClick={clearAll}>
                        Clear all
                      </button>
                    }
                  >
                    No term matches these filters.
                  </S3State>
                )
              ) : (
                <div className="tbl tt">
                  <div className="th" role="row">
                    <span>
                      <SortHead label="Term" sortKey="term" sort={sort} onSort={onSort} />
                    </span>
                    <span>
                      <SortHead label="Teaching" sortKey="teaching" sort={sort} onSort={onSort} />
                    </span>
                    <span>
                      <SortHead label="Advising deadline" sortKey="advising" sort={sort} onSort={onSort} />
                    </span>
                    <span>
                      <SortHead label="Swap deadline" sortKey="swap" sort={sort} onSort={onSort} />
                    </span>
                    <span>
                      <SortHead label="Status" sortKey="status" sort={sort} onSort={onSort} />
                    </span>
                    <span />
                  </div>
                  <div className="tt-body" ref={bodyRef} tabIndex={0} role="region" aria-label="Terms list, scrolls">
                    {pageRows.map((t) => {
                      const st = termStatus(t);
                      return (
                        <Link
                          key={t._id}
                          to={`/admin/terms/${t._id}/edit`}
                          className={`tr${st.label === 'Current' ? ' is-cur' : ''}${t._id === createdId ? ' is-new' : ''}`}
                          aria-label={`Edit ${termName(t)}`}
                        >
                          <div className="tt-nm">
                            <b>{termName(t)}</b>
                            <span>
                              {formatDate(t.termStart)} – {formatDate(t.termEnd)}
                            </span>
                          </div>
                          <div className="tt-dl c-tc">
                            <span className="tt-k">Teaching</span>
                            {shortDate(t.teachingStart)} – {formatDate(t.teachingEnd)}
                          </div>
                          <DeadlineCell date={t.advisingDeadline} label="Advising deadline" className="c-ad" />
                          <DeadlineCell date={t.normalSwapDeadline} label="Swap deadline" className="c-sw" />
                          <div className="c-st">
                            <span className={`chip ${st.chip}`.trim()}>{st.label}</span>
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
              {!loading && pager.total > 0 && (
                <div className="lp-foot">
                  <ListPager pager={pager} />
                </div>
              )}
            </>
          )}
        </section>

        <Toast message={toast} onClose={closeToast} />
      </div>
    </Shell>
  );
}
