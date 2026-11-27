import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar, { SubjectButtons } from '../../components/s3/ListToolbar.jsx';
import Pager from '../../components/s3/Pager.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import { coursesApi } from '../../services/coursesApi.js';
import { COURSE_TYPES, MAJORS, SEASONS, SEMESTERS, TYPE_STYLE, readCatalogueView, saveCatalogueView } from '../../utils/courses.js';
import { SUBJECTS, fuzzyMatch, subjectName, subjectOf } from '../../utils/s3search.js';

const FILTER_KEYS = ['search', 'type', 'major', 'semester', 'season', 'subj'];
const SORTS = ['code', 'hours', 'type', 'majors', 'sem', 'season', 'prereqs'];

const codeList = (courses = []) => courses.map((c) => c.courseCode).join(', ');
const byCode = (a, b) => String(a.courseCode).localeCompare(String(b.courseCode), 'en', { numeric: true });

export default function CoursesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');

  const f = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || '']));
  const subjects = f.subj ? f.subj.split(',') : [];
  const sortBy = SORTS.includes(searchParams.get('sort')) ? searchParams.get('sort') : 'sem';
  const asc = searchParams.get('dir') !== 'desc';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const per = [5, 10, 25, 50].includes(Number(searchParams.get('per'))) ? Number(searchParams.get('per')) : 10;

  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state, location.search, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    coursesApi
      .list({ signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (list.status !== 'ready') return;
    const { lastOpened } = readCatalogueView();
    if (!lastOpened) return;
    saveCatalogueView({ search: location.search });
    const course = list.data.find((c) => c._id === lastOpened);
    if (course) document.querySelector(`[aria-label^="Open ${course.courseCode} "]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.status]);

  const updateParams = (changes, keepPage = false) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    if (!keepPage) next.delete('page');
    setSearchParams(next, { replace: true });
  };
  const setFilter = (name, value) => updateParams({ [name]: value });
  const toggleSubject = (key) => setFilter('subj', (subjects.includes(key) ? subjects.filter((s) => s !== key) : [...subjects, key]).join(','));
  const clearAll = () => updateParams(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));
  const clearChip = (key) => {
    if (key.startsWith('subj:')) setFilter('subj', subjects.filter((s) => s !== key.slice(5)).join(','));
    else setFilter(key, '');
  };
  const changeSort = (key) => {
    const dir = sortBy === key && asc ? 'desc' : '';
    updateParams({ sort: key === 'sem' ? '' : key, dir });
  };

  const openCourse = (course) => saveCatalogueView({ search: location.search, lastOpened: course._id });

  const courses = list.data;
  const passes = useCallback(
    (c, skipType, skipSubj) =>
      (!f.search.trim() || fuzzyMatch(f.search, `${c.courseCode} ${c.courseName}`)) &&
      (!f.major || (c.facultyMajor || []).includes(f.major)) &&
      (!f.semester || String(c.recommendedSemester) === f.semester) &&
      (!f.season || (c.offeringSeason || []).includes(f.season)) &&
      (skipType || !f.type || c.courseType === f.type) &&
      (skipSubj || !subjects.length || subjects.includes(subjectOf(c.courseCode))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchParams]
  );

  const rows = useMemo(() => {
    const out = courses.filter((c) => passes(c));
    out.sort((a, b) => {
      let v;
      const text = (x) => String(x ?? '');
      if (sortBy === 'code') v = byCode(a, b);
      else if (sortBy === 'hours') v = (a.creditHours ?? 0) - (b.creditHours ?? 0);
      else if (sortBy === 'type') v = text(a.courseType).localeCompare(text(b.courseType)) || byCode(a, b);
      else if (sortBy === 'majors') v = text(a.facultyMajor?.join(' ')).localeCompare(text(b.facultyMajor?.join(' '))) || byCode(a, b);
      else if (sortBy === 'season') v = text(a.offeringSeason?.join(' ')).localeCompare(text(b.offeringSeason?.join(' '))) || byCode(a, b);
      else if (sortBy === 'prereqs') v = (a.prerequisites?.length ?? 0) - (b.prerequisites?.length ?? 0) || byCode(a, b);
      else v = (a.recommendedSemester ?? 0) - (b.recommendedSemester ?? 0) || byCode(a, b);
      return asc ? v : -v;
    });
    return out;
  }, [courses, passes, sortBy, asc]);

  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * per, cur * per);

  const typeBase = courses.filter((c) => passes(c, true));
  const views = [{ value: '', label: 'All', count: typeBase.length }].concat(
    COURSE_TYPES.map((t) => ({ value: t, label: t, count: typeBase.filter((c) => c.courseType === t).length }))
  );
  const subjBase = courses.filter((c) => passes(c, false, true));
  const subjCounts = {};
  subjBase.forEach((c) => {
    const k = subjectOf(c.courseCode);
    subjCounts[k] = (subjCounts[k] || 0) + 1;
  });

  const chips = [];
  if (f.search.trim()) chips.push({ key: 'search', label: `Search: ${f.search.trim()}` });
  subjects.forEach((k) => chips.push({ key: `subj:${k}`, label: `Subject: ${subjectName(k)}` }));
  if (f.major) chips.push({ key: 'major', label: `Major: ${f.major}` });
  if (f.semester) chips.push({ key: 'semester', label: `Semester: ${f.semester}` });
  if (f.season) chips.push({ key: 'season', label: `Offered in: ${f.season}` });

  const filterCount = subjects.length + (f.major ? 1 : 0) + (f.semester ? 1 : 0) + (f.season ? 1 : 0);

  const sortBtn = (key, label) => {
    const on = sortBy === key;
    return (
      <button type="button" aria-label={`Sort by ${label.toLowerCase()}${on ? (asc ? ', ascending' : ', descending') : ''}`} onClick={() => changeSort(key)}>
        {label}
        {on && (
          <>
            {' '}
            <i className={`ic ic-${asc ? 'up' : 'dn'}`} aria-hidden="true" />
          </>
        )}
      </button>
    );
  };

  const closeToast = useCallback(() => setToast(''), []);
  const loading = list.status === 'loading';

  return (
    <Shell path={['ADMINISTRATOR', 'COURSE_CATALOGUE']} help="Search or filter the catalogue, then open a course to see, edit or delete it.">
      <div className="s3">
        <PageHead
          title="Course catalogue"
          subtitle="Every course in the curriculum, with its credit hours, majors, seasons and prerequisites."
          actions={
            <>
              <button type="button" className="btn" onClick={() => navigate('/admin/courses/import')}>
                <i className="ic ic-file" aria-hidden="true" />
                Import CSV
              </button>
              <button type="button" className="btn pri" onClick={() => navigate('/admin/courses/new')}>
                <i className="ic ic-plus" aria-hidden="true" />
                New course
              </button>
            </>
          }
        />

        <section className="win" aria-labelledby="cc-title">
          <div className="win-t wt">
            <span className="t" id="cc-title">
              Courses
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
              The courses could not load. {list.error}
            </S3State>
          ) : (
            <>
              <ListToolbar
                searchLabel="Search courses by code or name"
                placeholder="Code or name, e.g. CSEN 501 or databases"
                query={f.search}
                onQuery={(v) => setFilter('search', v)}
                filterCount={filterCount}
                panel={
                  <>
                    <SubjectButtons subjects={SUBJECTS} selected={subjects} counts={subjCounts} onToggle={toggleSubject} />
                    <div className="field">
                      <label htmlFor="cmaj">Major</label>
                      <select id="cmaj" value={f.major} onChange={(e) => setFilter('major', e.target.value)}>
                        <option value="">Any major</option>
                        {MAJORS.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="csem">Semester</label>
                      <select id="csem" value={f.semester} onChange={(e) => setFilter('semester', e.target.value)}>
                        <option value="">Any semester</option>
                        {SEMESTERS.map((n) => (
                          <option key={n} value={String(n)}>
                            Semester {n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                }
                moreActive={f.season ? 1 : 0}
                panelMore={
                  <>
                    <div className="field">
                      <label htmlFor="csea">Offered in</label>
                      <select id="csea" value={f.season} onChange={(e) => setFilter('season', e.target.value)}>
                        <option value="">Any season</option>
                        {SEASONS.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </>
                }
                views={views}
                view={f.type}
                onView={(v) => setFilter('type', v)}
                viewsLabel="Show courses"
                chips={chips}
                onClearChip={clearChip}
                onClearAll={clearAll}
              />

              {loading ? (
                <p className="cap" role="status">
                  <span>Loading courses…</span>
                </p>
              ) : rows.length === 0 ? (
                courses.length === 0 ? (
                  <S3State title="No courses yet">The catalogue is empty. Add the first course with New course.</S3State>
                ) : (
                  <S3State
                    title="No matches"
                    action={
                      <button type="button" className="btn" onClick={clearAll}>
                        Clear all
                      </button>
                    }
                  >
                    No course matches these filters.
                  </S3State>
                )
              ) : (
                <div className="tbl tt cc">
                  <div className="th" role="row">
                    <span>{sortBtn('code', 'Course')}</span>
                    <span>{sortBtn('hours', 'Hours')}</span>
                    <span>{sortBtn('type', 'Type')}</span>
                    <span>{sortBtn('majors', 'Majors')}</span>
                    <span>{sortBtn('sem', 'Semester')}</span>
                    <span>{sortBtn('season', 'Offered in')}</span>
                    <span>{sortBtn('prereqs', 'Prerequisites')}</span>
                    <span />
                  </div>
                  <div className="tt-body">
                    {shown.map((c) => (
                      <Link
                        key={c._id}
                        className="tr"
                        to={`/admin/courses/${c._id}`}
                        aria-label={`Open ${c.courseCode} ${c.courseName}`}
                        onClick={() => openCourse(c)}
                      >
                        <div className="tt-nm">
                          <b>{c.courseCode}</b>
                          <span>{c.courseName}</span>
                        </div>
                        <div className="tt-dl c-hr">
                          <span className="tt-k">Hours</span>
                          {c.creditHours ?? '—'}
                        </div>
                        <div className="c-ty">
                          <span className={`chip ${TYPE_STYLE[c.courseType]?.chip || ''}`.trim()}>{c.courseType || 'No type'}</span>
                        </div>
                        <div className="tt-dl c-mj">
                          <span className="tt-k">Majors</span>
                          {c.facultyMajor?.length ? c.facultyMajor.join(' · ') : '—'}
                        </div>
                        <div className="tt-dl c-sm">
                          <span className="tt-k">Semester</span>
                          {c.recommendedSemester ?? '—'}
                        </div>
                        <div className="tt-dl c-of">
                          <span className="tt-k">Offered in</span>
                          {c.offeringSeason?.length ? c.offeringSeason.join(' · ') : '—'}
                        </div>
                        <div className="tt-dl c-pr">
                          <span className="tt-k">Prerequisites</span>
                          {c.prerequisites?.length ? codeList(c.prerequisites) : <span>None</span>}
                        </div>
                        <span className="gobox" aria-hidden="true">
                          ›
                        </span>
                      </Link>
                    ))}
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
