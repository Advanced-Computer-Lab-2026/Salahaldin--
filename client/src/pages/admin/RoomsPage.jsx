import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ListToolbar from '../../components/s3/ListToolbar.jsx';
import Pager from '../../components/s3/Pager.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './RoomsPage.css';
import { roomsApi } from '../../services/roomsApi.js';
import { byBuildingThenCode, byCode, isActiveRoom, seats } from '../../utils/rooms.js';

// Exam timetabling, screen 1 (Administrator): the exam rooms the timetable seats students in. Search, filter by
// building and status, sort, page; open a room to edit, deactivate or reactivate it. There is no delete: exams keep
// pointing at their rooms. The list, its search and its filters live in the address, like every other list.
//   /admin/exams/rooms   ·   new: /admin/exams/rooms/new   ·   edit: /admin/exams/rooms/:roomId/edit

const FILTER_KEYS = ['search', 'status', 'building'];
const SORTS = ['building', 'code', 'seats', 'status'];
const STATUS_VIEWS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' }
];

const matchesSearch = (room, query) => {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return !q || `${room.code} ${room.building || ''}`.toLowerCase().includes(q);
};

export default function RoomsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [list, setList] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const f = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || '']));
  const sortBy = SORTS.includes(searchParams.get('sort')) ? searchParams.get('sort') : 'building';
  const asc = searchParams.get('dir') !== 'desc';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const per = [5, 10, 25, 50].includes(Number(searchParams.get('per'))) ? Number(searchParams.get('per')) : 10;

  // A save on the form page comes back here with its message.
  useEffect(() => {
    if (!location.state?.toast) return;
    setToast(location.state.toast);
    navigate({ search: location.search }, { replace: true, state: null });
  }, [location.state, location.search, navigate]);

  useEffect(() => {
    const controller = new AbortController();
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    roomsApi
      .list({ signal: controller.signal })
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
  const changeSort = (key) => {
    const dir = sortBy === key && asc ? 'desc' : '';
    updateParams({ sort: key === 'building' ? '' : key, dir });
  };

  const rooms = list.data;
  const buildings = useMemo(
    () => [...new Set(rooms.map((r) => r.building).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    [rooms]
  );
  // A building in the address that no room has (typed in, or renamed since) is ignored rather than hiding everything.
  const building = buildings.includes(f.building) ? f.building : '';
  const status = STATUS_VIEWS.some((v) => v.value === f.status) ? f.status : '';

  const passes = useCallback(
    (r, skipStatus = false) =>
      matchesSearch(r, f.search) &&
      (!building || r.building === building) &&
      (skipStatus || !status || (status === 'active') === isActiveRoom(r)),
    [f.search, building, status]
  );

  const rows = useMemo(() => {
    const out = rooms.filter((r) => passes(r));
    out.sort((a, b) => {
      let v;
      if (sortBy === 'code') v = byCode(a, b);
      else if (sortBy === 'seats') v = (a.capacity ?? 0) - (b.capacity ?? 0) || byBuildingThenCode(a, b);
      else if (sortBy === 'status') v = Number(isActiveRoom(b)) - Number(isActiveRoom(a)) || byBuildingThenCode(a, b);
      else v = byBuildingThenCode(a, b);
      return asc ? v : -v;
    });
    return out;
  }, [rooms, passes, sortBy, asc]);

  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages);
  const shown = rows.slice((cur - 1) * per, cur * per);

  const statusBase = rooms.filter((r) => passes(r, true));
  const views = STATUS_VIEWS.map((v) => ({
    ...v,
    count: v.value ? statusBase.filter((r) => (v.value === 'active') === isActiveRoom(r)).length : statusBase.length
  }));

  // What the generator can use: only active rooms count, and a room's seats are shared by every exam in a session.
  const active = rooms.filter(isActiveRoom);
  const activeSeats = active.reduce((sum, r) => sum + (r.capacity || 0), 0);

  const chips = [];
  if (f.search.trim()) chips.push({ key: 'search', label: `Search: ${f.search.trim()}` });
  if (building) chips.push({ key: 'building', label: `Building: ${building}` });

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

  const loading = list.status === 'loading';

  return (
    <Shell path={['ADMINISTRATOR', 'EXAMS', 'EXAM_ROOMS']} help="Exam rooms seat students during exams. Open a room to change its seats or take it out of use.">
      <div className="s3">
        <PageHead
          title="Exam rooms"
          subtitle="The rooms the exam timetable uses, with their exam seats. Several exams can share a room in one session."
          actions={
            <button type="button" className="btn pri" onClick={() => navigate('/admin/exams/rooms/new')}>
              <i className="ic ic-plus" aria-hidden="true" />
              New room
            </button>
          }
        />

        <section className="win" aria-labelledby="rm-title">
          <div className="win-t wt">
            <span className="t" id="rm-title">
              Rooms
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
              The rooms could not load. {list.error}
            </S3State>
          ) : (
            <>
              <ListToolbar
                searchLabel="Search rooms by code or building"
                placeholder="Code or building, e.g. H12 or Exam Hall"
                query={f.search}
                onQuery={(v) => setFilter('search', v)}
                filterCount={building ? 1 : 0}
                panel={
                  <div className="field">
                    <label htmlFor="rm-bld">Building</label>
                    <select id="rm-bld" value={building} onChange={(e) => setFilter('building', e.target.value)}>
                      <option value="">Any building</option>
                      {buildings.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                }
                views={views}
                view={status}
                onView={(v) => setFilter('status', v)}
                viewsLabel="Show rooms"
                chips={chips}
                onClearChip={(key) => setFilter(key, '')}
                onClearAll={clearAll}
              />

              {!loading && rooms.length > 0 && (
                <p className="cap rm-cap" aria-live="polite">
                  <span>
                    <b>{active.length}</b> active {active.length === 1 ? 'room' : 'rooms'} · <b>{activeSeats.toLocaleString('en-US')}</b> exam seats per
                    session
                    {rooms.length > active.length ? ` · ${rooms.length - active.length} inactive` : ''}
                  </span>
                </p>
              )}

              {loading ? (
                <p className="cap" role="status">
                  <span>Loading rooms…</span>
                </p>
              ) : rows.length === 0 ? (
                rooms.length === 0 ? (
                  <S3State title="No rooms yet">The exam timetable needs rooms to seat students. Add the first one with New room.</S3State>
                ) : (
                  <S3State
                    title="No matches"
                    action={
                      <button type="button" className="btn" onClick={() => updateParams({ search: '', building: '', status: '' })}>
                        Clear all
                      </button>
                    }
                  >
                    No room matches this search and these filters.
                  </S3State>
                )
              ) : (
                <div className="tbl tt rm">
                  <div className="th" role="row">
                    <span>{sortBtn('code', 'Room')}</span>
                    <span>{sortBtn('building', 'Building')}</span>
                    <span>{sortBtn('seats', 'Exam seats')}</span>
                    <span>{sortBtn('status', 'Status')}</span>
                    <span />
                  </div>
                  <div className="tt-body">
                    {shown.map((r) => (
                      <Link
                        key={r._id}
                        className={`tr${isActiveRoom(r) ? '' : ' rm-off'}`}
                        to={`/admin/exams/rooms/${r._id}/edit`}
                        state={{ back: `${location.pathname}${location.search}` }}
                        aria-label={`Edit room ${r.code}${isActiveRoom(r) ? '' : ' (inactive)'}`}
                      >
                        <div className="tt-nm">
                          <b>{r.code}</b>
                        </div>
                        <div className="tt-dl rm-bl">
                          <span className="tt-k">Building</span>
                          {r.building || <span className="mut">No building</span>}
                        </div>
                        <div className="tt-dl rm-st">
                          <span className="tt-k">Exam seats</span>
                          {seats(r.capacity)}
                        </div>
                        <div className="rm-ac">
                          <span className={`chip ${isActiveRoom(r) ? 'green' : ''}`.trim()}>{isActiveRoom(r) ? 'Active' : 'Inactive'}</span>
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
