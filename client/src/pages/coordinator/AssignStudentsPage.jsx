import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { offeringsApi } from '../../services/offeringsApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { templatesApi } from '../../services/templatesApi.js';
import { slotLeft, termLabel } from '../../utils/offerings.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import SortTable from '../../components/s3/SortTable.jsx';
import DefsToolbar from '../../components/s3/DefsToolbar.jsx';
import ListPager, { usePagedRows } from '../../components/ui/ListPager.jsx';
import { useSort } from '../../components/s3/sortHead.jsx';
import './AssignStudentsPage.css';

const PAGE_SIZE = 100;
const MAX_PAGES = 10;
const MAX_PER_REQUEST = 300;
const STUDENT_ID = /^\d{2}-\d{4,5}$/;

const pad2 = (n) => String(n).padStart(2, '0');
const STATUS_TEXT = {
  'Schedule Assigned': 'Assigned',
  'Swap Request Open': 'Swap request open',
  'Swap Completed': 'Swap completed',
  'Swap Withdrawn': 'Assigned',
  'Swap Expired': 'Assigned'
};
const byStudentId = (a, b) => String(a.studentId).localeCompare(String(b.studentId));

async function loadCohort(major, semester, academicTerm, signal) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const data = await studentsApi.list(
      { studentType: 'NormalStudent', major, semester, academicTerm, accountStatus: 'active', sortBy: 'studentId', page, limit: PAGE_SIZE },
      { signal }
    );
    all.push(...(data?.students || []));
    if (page >= (data?.totalPages || 1)) break;
  }
  return all;
}

export default function AssignStudentsPage() {
  const { templateId } = useParams();

  const [template, setTemplate] = useState({ status: 'loading', data: null, error: '' });
  const [students, setStudents] = useState({ status: 'idle', data: [], error: '' });
  const [seats, setSeats] = useState({ status: 'idle', bySlot: new Map(), error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [pasted, setPasted] = useState('');
  const [pasteNote, setPasteNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [idsOpen, setIdsOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setTemplate((prev) => ({ ...prev, status: 'loading', error: '' }));
    templatesApi
      .detail(templateId, { signal: controller.signal })
      .then((data) => setTemplate({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setTemplate({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [templateId, reloadKey]);

  const t = template.data;

  useEffect(() => {
    if (!t) return undefined;
    const controller = new AbortController();
    setStudents((prev) => ({ ...prev, status: 'loading', error: '' }));
    loadCohort(t.major, t.semester, t.academicTerm?._id, controller.signal)
      .then((data) => setStudents({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setStudents({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [t]);

  useEffect(() => {
    if (!t?.academicTerm?._id) return undefined;
    const controller = new AbortController();
    setSeats((prev) => ({ ...prev, status: 'loading', error: '' }));
    offeringsApi
      .list(t.academicTerm._id, { signal: controller.signal })
      .then((data) => {
        const bySlot = new Map((data || []).flatMap((o) => (o.slots || []).map((s) => [String(s._id), s])));
        setSeats({ status: 'ready', bySlot, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setSeats({ status: 'error', bySlot: new Map(), error: err.message });
      });
    return () => controller.abort();
  }, [t]);

  const name = t ? `${t.major} ${t.semester} · T-${pad2(t.groupNumber)}` : 'Study group';

  const sessions = useMemo(
    () =>
      (t?.courses || []).flatMap((c) =>
        (c.slots || []).map((s) => ({ ...s, code: c.course?.courseCode || 'Course', live: seats.bySlot.get(String(s.slotId)) }))
      ),
    [t, seats.bySlot]
  );
  const fewest = sessions.length && seats.status === 'ready' ? Math.min(...sessions.map((s) => (s.live ? slotLeft(s.live) : 0))) : null;

  const query = search.trim().toLowerCase();
  // The list standard: search, sort by any column, pages. "Tick all shown" still ticks every match, not just this page.
  const { sort, onSort, sortRows } = useSort('student');
  const shown = sortRows(
    students.data.filter((s) => !query || [s.studentId, s.fullName, s.gucEmail].join(' ').toLowerCase().includes(query)).sort(byStudentId),
    {
      student: (s) => (s.fullName || '').toLowerCase(),
      schedule: (s) => (s.groupNumber == null ? '' : STATUS_TEXT[s.workflowStatus] || s.workflowStatus || ''),
      group: (s) => (s.groupNumber == null ? -1 : s.groupNumber)
    }
  );
  const { pageRows, pager } = usePagedRows(shown, { id: 'assignStudents', resetKey: query + JSON.stringify(sort) });
  const allShownSelected = shown.length > 0 && shown.every((s) => selected.has(String(s.id)));
  const count = selected.size;

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleShown = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      shown.forEach((s) => (allShownSelected ? next.delete(String(s.id)) : next.add(String(s.id))));
      return next;
    });

  const addPasted = () => {
    const ids = [
      ...new Set(
        pasted
          .split(/[\s,;]+/)
          .map((v) => v.trim())
          .filter(Boolean)
      )
    ];
    if (ids.length === 0) {
      setPasteNote('Paste at least one student ID, like 53-11010.');
      return false;
    }
    const byId = new Map(students.data.map((s) => [s.studentId, s]));
    const bad = ids.filter((id) => !STUDENT_ID.test(id));
    const missing = ids.filter((id) => STUDENT_ID.test(id) && !byId.has(id));
    const found = ids.filter((id) => byId.has(id));
    setSelected((prev) => new Set([...prev, ...found.map((id) => String(byId.get(id).id))]));
    const parts = [`${found.length} ${found.length === 1 ? 'student' : 'students'} ticked.`];
    if (bad.length) parts.push(`Not a student ID: ${bad.join(', ')}.`);
    if (missing.length) parts.push(`Not an active ${t.major} semester ${t.semester} normal student: ${missing.join(', ')}.`);
    setPasteNote(parts.join(' '));
    if (bad.length === 0 && missing.length === 0) {
      setPasted('');
      setPasteNote('');
      setToast(parts[0]);
      return true;
    }
    return false;
  };

  const closeToast = useCallback(() => setToast(''), []);
  const askAssign = () => {
    setServerError('');
    if (count === 0) return;
    if (count > MAX_PER_REQUEST) {
      setServerError(`Assign at most ${MAX_PER_REQUEST} students at a time.`);
      return;
    }
    setConfirming(true);
  };

  const handleAssign = async () => {
    setServerError('');
    setSubmitting(true);
    try {
      const data = await templatesApi.assignStudents(templateId, [...selected]);
      const list = data?.results || [];
      const changed = list.filter((r) => r.action !== 'unchanged').length;
      setSelected(new Set());
      setConfirming(false);
      setToast(
        changed === 0
          ? `Nothing changed: every ticked student was already in ${name} with the same schedule.`
          : `${changed} ${changed === 1 ? 'student now has' : 'students now have'} the ${name} schedule.`
      );
      setReloadKey((k) => k + 1);
    } catch (err) {
      setConfirming(false);
      const text = cleanMessage(err.message);
      setServerError(/nobody was assigned/i.test(text) ? text : `Nobody was assigned. ${text}`);
    } finally {
      setSubmitting(false);
    }
  };

  const picked = students.data.filter((s) => selected.has(String(s.id)));
  const moving = picked.filter((s) => s.groupNumber != null && s.groupNumber !== t?.groupNumber);
  const fromGroups = [...new Set(moving.map((s) => s.groupNumber))].sort((a, b) => a - b);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const backTo = t ? `/coordinator/templates?term=${t.academicTerm?._id}` : '/coordinator/templates';
  const tight =
    sessions.length && seats.status === 'ready'
      ? sessions.reduce((min, s) => (!min || (s.live ? slotLeft(s.live) : 0) < (min.live ? slotLeft(min.live) : 0) ? s : min), null)
      : null;
  const groupText = (n) => (n == null ? '—' : n === t?.groupNumber ? `T-${pad2(n)} (this group)` : `T-${pad2(n)}`);

  return (
    <Shell
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES', t ? `${t.major} ${t.semester} · T-${pad2(t.groupNumber)}` : 'TEMPLATE', 'ASSIGN']}
      backTo={backTo}
      help="Ticked students get this group's schedule. Students from another group are moved, and their old seats are freed."
    >
      <PageHead
        title="Assign students"
        chip={t && <span className="chip blue">{name}</span>}
        subtitle={t ? `${termLabel(t.academicTerm)} · every ticked student gets this group’s schedule` : 'Normal students in a study group.'}
        box={
          t && (
            <NextBox turn={false} icon="user">
              Students already in another group are moved, and their old seats are freed.
            </NextBox>
          )
        }
      />

      {template.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load the template</b>
            <span>{cleanMessage(template.error)}</span>
            <div className="row u-gap-8">
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
              <Link className="btn sm" to="/coordinator/templates">
                Back to templates
              </Link>
            </div>
          </div>
        </div>
      )}

      {template.status === 'loading' && !t && (
        <p className="mut" role="status">
          Loading the template…
        </p>
      )}

      {serverError && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      {t && (
        <section className="win as-win s3" aria-label="Students">
          <DefsToolbar
            search={{ label: 'Search by student ID, name or email', placeholder: 'Student ID (53-11010), name or email', value: search, onChange: setSearch }}
            onClearAll={() => setSearch('')}
            lead={
              <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => setIdsOpen(true)} disabled={students.status !== 'ready'}>
                Tick by student IDs…
              </button>
            }
          />
          <div className="rescap as-cap" aria-live="polite">
            <button type="button" className="btn sm" onClick={toggleShown} disabled={shown.length === 0}>
              {allShownSelected ? 'Untick all shown' : 'Tick all shown'}
            </button>
            <b>
              {count} ticked of {shown.length} shown
            </b>
            <span className="as-x">
              <span>
                <span className="cf-k">Assigned now</span>
                {t.assignedStudents ?? 0}
              </span>
              <span>
                <span className="cf-k">Sessions</span>
                {sessions.length}
              </span>
              {tight && (
                <span>
                  <span className="cf-k">Fewest seats left</span>
                  {tight.live ? slotLeft(tight.live) : 0} · {tight.code} {tight.type.toLowerCase()}{' '}
                  {tight.type === 'Lecture' ? tight.groupNumber : pad2(tight.groupNumber)}
                </span>
              )}
            </span>
          </div>
          {students.status === 'error' ? (
            <div className="alert as-in" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>Could not load the students. {cleanMessage(students.error)}</span>
            </div>
          ) : students.status === 'loading' ? (
            <p className="mut as-in" role="status">
              Loading the students…
            </p>
          ) : shown.length === 0 ? (
            <p className="mut as-in">
              {query
                ? 'No student matches this search.'
                : `No active normal student is in ${t.major} semester ${t.semester}. Only those students can join this group.`}
            </p>
          ) : (
            <>
              <SortTable
                label="Normal students who can join this group"
                className="as-st"
                rows={pageRows}
                getRowKey={(s) => String(s.id)}
                onRowPick={(s) => toggle(String(s.id))}
                getRowLabel={(s) => `Tick or untick ${s.fullName}`}
                sort={sort}
                onSort={onSort}
                columns={[
                  {
                    key: 'tick',
                    header: '',
                    width: '32px',
                    render: (s) => (
                      <input type="checkbox" checked={selected.has(String(s.id))} onChange={() => toggle(String(s.id))} aria-label={`Tick ${s.fullName}`} />
                    )
                  },
                  {
                    key: 'student',
                    header: 'Student',
                    width: 'minmax(0, 1.2fr)',
                    sortKey: 'student',
                    render: (s) => (
                      <>
                        <span className="nm">{s.fullName}</span>
                        <span className="sub">{s.studentId || 'No student ID'}</span>
                      </>
                    )
                  },
                  {
                    key: 'schedule',
                    header: 'Schedule',
                    width: 'minmax(0, 1fr)',
                    sortKey: 'schedule',
                    render: (s) => (s.groupNumber == null ? 'None yet' : STATUS_TEXT[s.workflowStatus] || s.workflowStatus || '—')
                  },
                  { key: 'group', header: 'Current group', width: 'minmax(0, 1fr)', sortKey: 'group', render: (s) => groupText(s.groupNumber) }
                ]}
              />
              <div className="lp-foot">
                <ListPager pager={pager} />
              </div>
            </>
          )}
          <div className="as-foot">
            <span className="sp" />
            <Link className="btn" to={backTo}>
              Cancel
            </Link>
            {count > 0 ? (
              <button type="button" className="btn pri" aria-haspopup="dialog" onClick={askAssign} disabled={submitting || students.status !== 'ready'}>
                {submitting ? 'Assigning…' : `Assign ${plural(count, 'student', 'students')}…`}
              </button>
            ) : (
              <>
                <span className="why">
                  <i className="ic ic-warn" aria-hidden="true" />
                  Tick at least one student
                </span>
                <button type="button" className="btn pri" disabled>
                  Assign…
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {idsOpen && (
        <Modal title="Tick by student IDs" icon="user" onClose={() => setIdsOpen(false)}>
          <div className={`field ${pasteNote ? 'err' : ''}`.trim()}>
            <label htmlFor="as-paste">Student IDs</label>
            <textarea
              id="as-paste"
              className="inp area"
              rows={4}
              value={pasted}
              onChange={(event) => {
                setPasted(event.target.value);
                if (pasteNote) setPasteNote('');
              }}
              aria-invalid={Boolean(pasteNote)}
              aria-describedby="as-paste-msg"
              placeholder="53-11010, 53-11011 (paste a list)"
              data-autofocus
            />
            {pasteNote ? (
              <span className="msg-err" id="as-paste-msg" role="alert">
                <i className="ic ic-warn" aria-hidden="true" />
                {pasteNote}
              </span>
            ) : (
              <span className="help" id="as-paste-msg">
                Paste IDs from a sheet. Commas, spaces or new lines all work.
              </span>
            )}
          </div>
          <div className="row as-mgo">
            <button type="button" className="btn" onClick={() => setIdsOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn pri"
              onClick={() => {
                if (addPasted()) setIdsOpen(false);
              }}
            >
              Tick these
            </button>
          </div>
        </Modal>
      )}

      {confirming && t && (
        <Modal
          title={`Assign ${plural(count, 'student', 'students')} to T-${pad2(t.groupNumber)}?`}
          icon="user"
          onClose={() => setConfirming(false)}
          busy={submitting}
        >
          <span>
            Each gets the {name} schedule now.
            {moving.length > 0 &&
              ` ${moving.length} of them ${moving.length === 1 ? 'is' : 'are'} moving from ${fromGroups.map((g) => `T-${pad2(g)}`).join(', ')}; ${moving.length === 1 ? 'that seat is' : 'those seats are'} freed.`}
          </span>
          {fewest !== null && count > fewest && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn" aria-hidden="true" />
              <span>A session has only {plural(fewest, 'seat', 'seats')} left. If the students who need a new seat don’t fit, nobody is assigned.</span>
            </div>
          )}
          <div className="row as-mgo">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={submitting} data-autofocus>
              Go back
            </button>
            <button type="button" className="btn pri" onClick={handleAssign} disabled={submitting}>
              {submitting ? 'Assigning…' : 'Assign'}
            </button>
          </div>
        </Modal>
      )}
      <Toast message={toast} onClose={closeToast} duration={8000} />
    </Shell>
  );
}
