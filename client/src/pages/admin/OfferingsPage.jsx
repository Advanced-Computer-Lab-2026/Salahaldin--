import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar, { SubjectButtons } from '../../components/s3/ListToolbar.jsx';
import Pager from '../../components/s3/Pager.jsx';
import { SortHead, useSort } from '../../components/s3/sortHead.jsx';
import Confirm from '../../components/s3/Confirm.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { MAJORS, defaultTerm, seatsLeftByType, slotLeft, slotSummary, sortTerms, termLabel } from '../../utils/offerings.js';
import { readListView, saveListView } from '../../utils/listView.js';
import { SUBJECTS, fuzzyMatch, subjectName, subjectOf } from '../../utils/s3search.js';

const OFFERINGS_VIEW_KEY = 'usms:offerings-view';
const EMPTY = { q: '', status: '', major: '', subjects: [] };
const statusOf = (o) => o.publicationStatus || 'Unpublished';
const byCode = (a, b) => String(a.course?.courseCode).localeCompare(String(b.course?.courseCode), 'en', { numeric: true });

export default function OfferingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = location.state?.toast || '';
  const closeToast = useCallback(() => navigate({ search: location.search }, { replace: true, state: null }), [navigate, location.search]);
  const termId = searchParams.get('term') || '';

  const [saved] = useState(() => {
    const view = readListView(OFFERINGS_VIEW_KEY);
    return view.lastOpened ? view : {};
  });

  const [terms, setTerms] = useState({ status: 'loading', data: [], error: '' });
  const [list, setList] = useState({ status: 'idle', data: [], error: '' });
  const [f, setF] = useState(() => ({ ...EMPTY, ...saved.filters }));
  const [page, setPage] = useState(1);
  const [per, setPer] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [ticked, setTicked] = useState(() => new Set());
  const [bulkTo, setBulkTo] = useState(null);
  const [bulk, setBulk] = useState({ running: false, done: 0 });
  const [note, setNote] = useState('');
  const [bulkToast, setBulkToast] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setTerms((prev) => ({ ...prev, status: 'loading', error: '' }));
    termsApi
      .list({ signal: controller.signal })
      .then((data) => {
        const sorted = sortTerms(data || []);
        setTerms({ status: 'ready', data: sorted, error: '' });
        const fallback = defaultTerm(sorted);
        if (fallback && !sorted.some((t) => t._id === termId)) setSearchParams({ term: fallback._id }, { replace: true });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTerms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  useEffect(() => {
    if (!termId) {
      setList({ status: 'idle', data: [], error: '' });
      return undefined;
    }
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    offeringsApi
      .list(termId, { signal: controller.signal })
      .then((data) => setList({ status: 'ready', data: data || [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setList({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [termId, reloadKey]);

  // How many room/instructor clashes the term has: a warning above the list links to the Clashes page.
  const [clashCount, setClashCount] = useState(0);
  useEffect(() => {
    setClashCount(0);
    if (!termId) return undefined;
    const controller = new AbortController();
    offeringsApi
      .clashes(termId, { signal: controller.signal })
      .then((data) => setClashCount((data || []).length))
      .catch(() => {});
    return () => controller.abort();
  }, [termId, reloadKey]);

  useEffect(() => {
    if (list.status !== 'ready' || !saved.lastOpened) return;
    saveListView(OFFERINGS_VIEW_KEY, {});
    const offering = list.data.find((o) => o._id === saved.lastOpened);
    if (offering) document.querySelector(`[aria-label^="Open ${offering.course?.courseCode || 'offering'} "]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.status]);

  const update = (changes) => {
    setF((prev) => ({ ...prev, ...changes }));
    setPage(1);
    setNote('');
  };
  const chooseTerm = (id) => {
    setF(EMPTY);
    setTicked(new Set());
    setNote('');
    setPage(1);
    setSearchParams(id ? { term: id } : {});
  };
  const openOffering = (offering) => {
    saveListView(OFFERINGS_VIEW_KEY, { filters: f, lastOpened: offering._id });
    navigate(`/admin/offerings/${offering._id}`);
  };

  const offerings = list.data;
  const passes = (o, skipStatus, skipSubj) =>
    (!f.q.trim() || fuzzyMatch(f.q, [o.course?.courseCode, o.course?.courseName, ...(o.instructors || [])].join(' '))) &&
    (!f.major || (o.eligibleGroups || []).some((g) => g.major === f.major)) &&
    (skipSubj || !f.subjects.length || f.subjects.includes(subjectOf(o.course?.courseCode))) &&
    (skipStatus || !f.status || statusOf(o) === f.status);

  const { sort, onSort, sortRows } = useSort('course');
  const seats = (o) => (o.slots || []).reduce((sum, slot) => sum + slotLeft(slot), 0);
  const rows = useMemo(
    () =>
      sortRows(offerings.filter((o) => passes(o)).sort(byCode), {
        course: (o) => o.course?.courseCode || '',
        hours: (o) => o.course?.creditHours ?? 0,
        instructors: (o) => (o.instructors || []).join(', ').toLowerCase() || '~',
        slots: (o) => (o.slots || []).length,
        seats,
        status: (o) => statusOf(o)
      }),
    [offerings, f, sort] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * per, cur * per);

  const statusBase = offerings.filter((o) => passes(o, true));
  const views = [
    { value: '', label: 'All', count: statusBase.length },
    { value: 'Published', label: 'Published', count: statusBase.filter((o) => statusOf(o) === 'Published').length },
    { value: 'Unpublished', label: 'Unpublished', count: statusBase.filter((o) => statusOf(o) === 'Unpublished').length }
  ];
  const subjCounts = {};
  offerings
    .filter((o) => passes(o, false, true))
    .forEach((o) => {
      const k = subjectOf(o.course?.courseCode);
      subjCounts[k] = (subjCounts[k] || 0) + 1;
    });

  const chips = [];
  if (f.q.trim()) chips.push({ key: 'q', label: `Search: ${f.q.trim()}` });
  f.subjects.forEach((k) => chips.push({ key: `subj:${k}`, label: `Subject: ${subjectName(k)}` }));
  if (f.major) chips.push({ key: 'major', label: `Eligible major: ${f.major}` });
  const clearChip = (key) => {
    if (key === 'q') update({ q: '' });
    else if (key === 'major') update({ major: '' });
    else update({ subjects: f.subjects.filter((s) => s !== key.slice(5)) });
  };

  const visibleTicked = offerings.filter((o) => ticked.has(o._id));
  const allOn = shown.length > 0 && shown.every((o) => ticked.has(o._id));
  const toggleTick = (id) => {
    setNote('');
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleAll = () => {
    setNote('');
    setTicked((prev) => {
      const next = new Set(prev);
      shown.forEach((o) => (allOn ? next.delete(o._id) : next.add(o._id)));
      return next;
    });
  };

  const runBulk = async () => {
    const targets = visibleTicked.filter((o) => statusOf(o) !== bulkTo);
    if (!bulkTo || bulk.running) return;
    setBulk({ running: true, done: 0 });
    const refused = [];
    let changed = 0;
    for (const offering of targets) {
      try {
        await offeringsApi.setPublication(offering._id, bulkTo);
        changed += 1;
      } catch (err) {
        refused.push({ id: offering._id, code: offering.course?.courseCode || 'Offering', message: err.message });
      }
      setBulk((prev) => ({ ...prev, done: prev.done + 1 }));
    }
    const same = visibleTicked.length - targets.length;
    const verb = bulkTo === 'Published' ? 'Published' : 'Unpublished';
    const text =
      `${verb} ${changed}.` +
      (same ? ` ${same} ${same === 1 ? 'was' : 'were'} already ${bulkTo.toLowerCase()}.` : '') +
      (refused.length ? ` Refused ${refused.length} (${refused.map((r) => r.code).join(', ')}): ${refused[0].message}` : '');
    setBulk({ running: false, done: 0 });
    setBulkTo(null);
    setTicked(new Set(refused.map((r) => r.id)));
    setNote(text);
    if (!refused.length) setBulkToast(text);
    setReloadKey((k) => k + 1);
  };

  const loading = list.status === 'loading' || terms.status === 'loading';
  const currentTerm = terms.data.find((t) => t._id === termId);
  const filterCount = f.subjects.length + (f.major ? 1 : 0);
  const n = visibleTicked.length;

  const termPicker = (
    <div className="field of-term">
      <label className="vh" htmlFor="oterm">
        Term
      </label>
      <select id="oterm" value={termId} onChange={(e) => chooseTerm(e.target.value)}>
        {terms.data.length === 0 && <option value="">No terms</option>}
        {terms.data.map((t) => (
          <option key={t._id} value={t._id}>
            {termLabel(t)}
          </option>
        ))}
      </select>
    </div>
  );

  let body;
  if (terms.status === 'error' || list.status === 'error') {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        The offerings could not load. {terms.error || list.error}
      </S3State>
    );
  } else if (terms.status === 'ready' && terms.data.length === 0) {
    body = <S3State title="No terms yet">Create one under Academic terms first.</S3State>;
  } else if (loading) {
    body = (
      <p className="cap" role="status">
        <span>Loading offerings…</span>
      </p>
    );
  } else if (offerings.length === 0) {
    body = (
      <S3State
        title="No offerings yet"
        action={
          <button type="button" className="btn" onClick={() => navigate(`/admin/offerings/copy?term=${termId}`)}>
            Copy from a past term
          </button>
        }
      >
        {termLabel(currentTerm)} has no offerings yet. Copy them from a past term, or add them one by one.
      </S3State>
    );
  } else if (rows.length === 0) {
    body = (
      <S3State
        title="No matches"
        action={
          <button type="button" className="btn" onClick={() => update(EMPTY)}>
            Clear all
          </button>
        }
      >
        No offering matches these filters.
      </S3State>
    );
  } else {
    body = (
      <div className="tbl tt of">
        <div className="th" role="row">
          <span>
            <input type="checkbox" checked={allOn} onChange={toggleAll} aria-label="Tick all offerings on this page" />
          </span>
          <span>
            <SortHead label="Course" sortKey="course" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Hours" sortKey="hours" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Instructors" sortKey="instructors" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Slots" sortKey="slots" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Seats left" sortKey="seats" sort={sort} onSort={onSort} />
          </span>
          <span>
            <SortHead label="Status" sortKey="status" sort={sort} onSort={onSort} />
          </span>
          <span />
        </div>
        <div className="tt-body">
          {shown.map((o) => {
            const on = ticked.has(o._id);
            const code = o.course?.courseCode || 'Offering';
            return (
              <div
                key={o._id}
                className={`tr of-row${on ? ' ticked' : ''}`}
                onClick={(e) => {
                  if (e.target.closest('input, a, .c-tk')) return;
                  openOffering(o);
                }}
              >
                <span className="c-tk">
                  <input type="checkbox" checked={on} onChange={() => toggleTick(o._id)} aria-label={`Tick ${code}`} />
                </span>
                <Link
                  className="tt-nm"
                  to={`/admin/offerings/${o._id}`}
                  aria-label={`Open ${code} ${o.course?.courseName || ''}`.trim()}
                  onClick={() => saveListView(OFFERINGS_VIEW_KEY, { filters: f, lastOpened: o._id })}
                >
                  <b>{code}</b>
                  <span>{o.course?.courseName}</span>
                </Link>
                <div className="tt-dl c-hr">
                  <span className="tt-k">Hours</span>
                  {o.course?.creditHours ?? '—'}
                </div>
                <div className="tt-dl c-in">
                  <span className="tt-k">Instructors</span>
                  {o.instructors?.length ? o.instructors.join(', ') : 'Not set'}
                </div>
                <div className="tt-dl c-sl">
                  <span className="tt-k">Slots</span>
                  {slotSummary(o.slots)}
                </div>
                <div className="tt-dl c-se">
                  <span className="tt-k">Seats left</span>
                  {seatsLeftByType(o.slots)}
                </div>
                <div className="c-st">
                  <span className={`chip ${statusOf(o) === 'Published' ? 'green' : 'amber'}`}>{statusOf(o)}</span>
                </div>
                <span className="gobox" aria-hidden="true">
                  ›
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Shell
      path={['ADMINISTRATOR', 'OFFERINGS']}
      help="Pick a term, then open an offering to see all its lecture, tutorial and lab slots. Tick offerings to publish or unpublish them."
    >
      <div className="s3">
        <PageHead
          title="Course offerings"
          subtitle="The courses taught in a term, with their slots and seats. Only published offerings can be scheduled."
          actions={
            <>
              <button type="button" className="btn" onClick={() => navigate(termId ? `/admin/offerings/copy?term=${termId}` : '/admin/offerings/copy')}>
                <i className="ic ic-file" aria-hidden="true" />
                Copy from a past term
              </button>
              <button type="button" className="btn pri" onClick={() => navigate(termId ? `/admin/offerings/new?term=${termId}` : '/admin/offerings/new')}>
                <i className="ic ic-plus" aria-hidden="true" />
                New offering
              </button>
            </>
          }
        />

        {clashCount > 0 && (
          <div className="notice" role="status">
            <i className="ic ic-warn" aria-hidden="true" />
            <span className="sp">
              <b>
                {clashCount} {clashCount === 1 ? 'clash' : 'clashes'} to fix
              </b>{' '}
              in {termLabel(currentTerm)}: a room or an instructor is used twice at the same time.
            </span>
            <button type="button" className="btn sm" onClick={() => navigate(`/admin/offerings/clashes?term=${termId}`)}>
              See the clashes
            </button>
          </div>
        )}

        <section className="win" aria-labelledby="of-title">
          <div className="win-t wt">
            <span className="t" id="of-title">
              Offerings
            </span>
          </div>
          <ListToolbar
            lead={termPicker}
            searchLabel="Search offerings by course or instructor"
            placeholder="Course or instructor, e.g. CSEN 501 or Heba"
            query={f.q}
            onQuery={(v) => update({ q: v })}
            filterCount={filterCount}
            panel={
              <>
                <SubjectButtons
                  subjects={SUBJECTS}
                  selected={f.subjects}
                  counts={subjCounts}
                  onToggle={(k) => update({ subjects: f.subjects.includes(k) ? f.subjects.filter((s) => s !== k) : [...f.subjects, k] })}
                />
                <div className="field">
                  <label htmlFor="omaj">Eligible major</label>
                  <select id="omaj" value={f.major} onChange={(e) => update({ major: e.target.value })}>
                    <option value="">Any major</option>
                    {MAJORS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </>
            }
            views={views}
            view={f.status}
            onView={(v) => update({ status: v })}
            viewsLabel="Show offerings"
            chips={chips}
            onClearChip={clearChip}
            onClearAll={() => update(EMPTY)}
          />

          {(n > 0 || note) && (
            <div className="bulk" role="region" aria-label="Ticked offerings">
              <b>{n} ticked</b>
              {note && <span className="bulk-note">{note}</span>}
              <span className="sp" />
              {n > 0 && (
                <>
                  <button type="button" className="btn sm" onClick={() => setTicked(new Set())}>
                    Untick all
                  </button>
                  <button type="button" className="btn sm" onClick={() => setBulkTo('Unpublished')}>
                    Unpublish {n}…
                  </button>
                  <button type="button" className="btn sm" onClick={() => setBulkTo('Published')}>
                    Publish {n}…
                  </button>
                </>
              )}
            </div>
          )}

          {body}

          {!loading && rows.length > 0 && (
            <Pager
              total={rows.length}
              page={cur}
              per={per}
              onPage={setPage}
              onPer={(v) => {
                setPer(v);
                setPage(1);
              }}
            />
          )}
        </section>

        {bulkTo && (
          <Confirm
            title={`${bulkTo === 'Published' ? 'Publish' : 'Unpublish'} ${n} ${n === 1 ? 'offering' : 'offerings'}?`}
            keepLabel="Keep as they are"
            doLabel={bulk.running ? `Saving ${bulk.done + 1}…` : `${bulkTo === 'Published' ? 'Publish' : 'Unpublish'} ${n}`}
            busy={bulk.running}
            onKeep={() => setBulkTo(null)}
            onDo={runBulk}
          >
            {bulkTo === 'Published' ? (
              <p>Published offerings can be scheduled by advisors and seen by students.</p>
            ) : (
              <>
                <p>They can’t be scheduled any more.</p>
                <p className="mut">Unpublishing is refused for an offering an active or processed schedule uses. Those stay ticked so you can check them.</p>
              </>
            )}
          </Confirm>
        )}

        <Toast message={toast || bulkToast} onClose={toast ? closeToast : () => setBulkToast('')} />
      </div>
    </Shell>
  );
}
