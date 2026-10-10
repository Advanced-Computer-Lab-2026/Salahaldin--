import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import DataTable from '../../components/ui/DataTable.jsx';
import Field from '../../components/ui/Field.jsx';
import Checkbox from '../../components/ui/Checkbox.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { offeringsApi, termsApi } from '../../services/offeringsApi.js';
import { studentsApi } from '../../services/studentsApi.js';
import { templatesApi } from '../../services/templatesApi.js';
import { SLOT_STYLE, defaultTerm, slotLeft, sortTerms, termLabel } from '../../utils/offerings.js';
import { sessionName, sessionTime, templateName } from '../../utils/templates.js';
import { statusChipClass } from '../../utils/statusChips.js';
import './AssignStudentsPage.css';

const PAGE_SIZE = 100; // the most GET /users returns at once
const MAX_PAGES = 10;
const MAX_PER_REQUEST = 300; // the server's limit for one assignment
const STUDENT_ID = /^\d{2}-\d{4,5}$/;

const ACTION_TEXT = {
  assigned: () => 'Assigned',
  reassigned: (r) => (r.fromGroup !== null && r.fromGroup !== undefined ? `Moved from group ${r.fromGroup}` : 'Moved from another group'),
  refreshed: () => 'Updated to the latest template',
  unchanged: () => 'Already in this group'
};
const ACTION_CHIP = { assigned: 'green', reassigned: 'amber', refreshed: 'blue', unchanged: '' };

const byStudentId = (a, b) => String(a.studentId).localeCompare(String(b.studentId));
const STUDENT_SORTERS = {
  id: byStudentId,
  name: (a, b) => String(a.fullName).localeCompare(String(b.fullName)) || byStudentId(a, b),
  group: (a, b) => (a.groupNumber ?? Infinity) - (b.groupNumber ?? Infinity) || byStudentId(a, b)
};

// Every normal student of one major and semester (active accounts), page by page.
async function loadCohort(major, semester, signal) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const data = await studentsApi.list(
      { studentType: 'NormalStudent', major, semester, accountStatus: 'active', sortBy: 'studentId', page, limit: PAGE_SIZE },
      { signal }
    );
    all.push(...(data?.students || []));
    if (page >= (data?.totalPages || 1)) break;
  }
  return all;
}

// Coordinator "Assign students" (req 30): assign or reassign normal students to a study group. Each
// student's schedule for the template's term becomes a copy of the group's template; students who were
// in another group leave it and free their seats. All or nothing: if anyone can't join, or a session
// hasn't enough seats, nobody is assigned.
export default function AssignStudentsPage() {
  const { templateId } = useParams();
  const summaryRef = useRef(null);

  const [template, setTemplate] = useState({ status: 'loading', data: null, error: '' });
  const [students, setStudents] = useState({ status: 'idle', data: [], error: '' });
  const [seats, setSeats] = useState({ status: 'idle', bySlot: new Map(), error: '' });
  const [currentTermId, setCurrentTermId] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [pasted, setPasted] = useState('');
  const [pasteNote, setPasteNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');
  const [results, setResults] = useState(null);
  const [toast, setToast] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sort, setSort] = useState({ sortBy: 'id', sortDir: 'asc' });

  // The template (its group, term and sessions) and which term is the current one.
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
    termsApi
      .list({ signal: controller.signal })
      .then((data) => setCurrentTermId(defaultTerm(sortTerms(data || []))?._id || ''))
      .catch(() => {});
    return () => controller.abort();
  }, [templateId, reloadKey]);

  const t = template.data;

  // The normal students who can join: same major and semester, active.
  useEffect(() => {
    if (!t) return undefined;
    const controller = new AbortController();
    setStudents((prev) => ({ ...prev, status: 'loading', error: '' }));
    loadCohort(t.major, t.semester, controller.signal)
      .then((data) => setStudents({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setStudents({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [t]);

  // Seats left in every session of the template (from the term's offerings).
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

  const name = t ? templateName(t) : 'Study group';
  // The list's schedule status is for the current term, so it only means something for a current-term template.
  const showStatus = Boolean(t && currentTermId && t.academicTerm?._id === currentTermId);

  const sessions = useMemo(
    () =>
      (t?.courses || []).flatMap((c) =>
        (c.slots || []).map((s) => ({ ...s, code: c.course?.courseCode || 'Course', live: seats.bySlot.get(String(s.slotId)) }))
      ),
    [t, seats.bySlot]
  );
  const fewest = sessions.length && seats.status === 'ready' ? Math.min(...sessions.map((s) => (s.live ? slotLeft(s.live) : 0))) : null;

  const query = search.trim().toLowerCase();
  const shown = students.data
    .filter((s) => !query || [s.studentId, s.fullName, s.gucEmail].join(' ').toLowerCase().includes(query))
    .sort((a, b) => (sort.sortDir === 'asc' ? 1 : -1) * STUDENT_SORTERS[sort.sortBy](a, b));
  const toggleSort = (key) =>
    setSort((prev) => ({ sortBy: key, sortDir: prev.sortBy === key && prev.sortDir === 'asc' ? 'desc' : 'asc' }));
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

  // Pasted GUC IDs (e.g. from a sheet) tick the matching students; the rest are reported.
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
      return;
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
    if (bad.length === 0 && missing.length === 0) setPasted('');
  };

  const closeToast = useCallback(() => setToast(''), []);
  const askAssign = () => {
    setServerError('');
    if (count === 0) {
      setServerError('Tick at least one student to assign.');
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    if (count > MAX_PER_REQUEST) {
      setServerError(`Assign at most ${MAX_PER_REQUEST} students at a time.`);
      requestAnimationFrame(() => summaryRef.current?.focus());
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
      setResults(list);
      setSelected(new Set());
      setConfirming(false);
      setToast(
        changed === 0
          ? `Nothing changed: every ticked student was already in ${name} with the same schedule.`
          : `${changed} ${changed === 1 ? 'student now has' : 'students now have'} the ${name} schedule.`
      );
      // Seats, counts and statuses changed: load them again.
      setReloadKey((k) => k + 1);
    } catch (err) {
      // The seat error already says nobody was assigned; other errors (e.g. a student who can't join) don't.
      setConfirming(false);
      setServerError(/nobody was assigned/i.test(err.message) ? err.message : `Nobody was assigned. ${err.message}`);
      requestAnimationFrame(() => summaryRef.current?.focus());
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    {
      key: 'pick',
      header: <Checkbox checked={allShownSelected} onChange={toggleShown} disabled={shown.length === 0} aria-label="Tick every student shown" />,
      width: '64px',
      render: (s) => <Checkbox checked={selected.has(String(s.id))} onChange={() => toggle(String(s.id))} aria-label={`Tick ${s.fullName}`} />
    },
    { key: 'id', header: 'Student ID', width: '130px', sortKey: 'id', render: (s) => s.studentId || '—' },
    {
      key: 'name',
      header: 'Name',
      width: 'minmax(0,1.6fr)',
      sortKey: 'name',
      render: (s) => (
        <>
          {s.fullName}
          <span className="sub">{s.gucEmail}</span>
        </>
      )
    },
    ...(showStatus
      ? [
          {
            key: 'status',
            header: 'Schedule',
            width: 'minmax(0,1fr)',
            render: (s) => (s.workflowStatus ? <span className={statusChipClass(s.workflowStatus)}>{s.workflowStatus}</span> : '—')
          },
          {
            key: 'group',
            header: 'Current group',
            width: '150px',
            sortKey: 'group',
            render: (s) =>
              s.groupNumber == null ? (
                <span className="mut">—</span>
              ) : s.groupNumber === t.groupNumber ? (
                <span className="chip ink">This group</span>
              ) : (
                `Group ${s.groupNumber}`
              )
          }
        ]
      : [])
  ];

  const resultColumns = [
    { key: 'id', header: 'Student ID', width: '130px', render: (r) => r.student?.studentId || '—' },
    { key: 'name', header: 'Name', width: 'minmax(0,1.6fr)', render: (r) => r.student?.fullName || '—' },
    {
      key: 'action',
      header: 'Result',
      width: 'minmax(0,1fr)',
      render: (r) => <span className={`chip ${ACTION_CHIP[r.action] || ''}`.trim()}>{(ACTION_TEXT[r.action] || (() => r.action))(r)}</span>
    }
  ];
  const picked = students.data.filter((s) => selected.has(String(s.id)));
  const joining = picked.filter((s) => s.groupNumber == null);
  const moving = picked.filter((s) => s.groupNumber != null && s.groupNumber !== t?.groupNumber);
  const staying = picked.filter((s) => s.groupNumber != null && s.groupNumber === t?.groupNumber);
  const fromGroups = [...new Set(moving.map((s) => s.groupNumber))].sort((a, b) => a - b);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const backTo = `/coordinator/templates/${templateId}/edit`;
  const listLink = t ? `/coordinator/templates?term=${t.academicTerm?._id}` : '/coordinator/templates';

  return (
    <Shell
      path={['COORDINATOR', 'SCHEDULE_TEMPLATES', 'ASSIGN_STUDENTS']}
      backTo={backTo}
      tip="Ticked students get this group's schedule. Students from another group are moved, and their old seats are freed."
      keybar={[
        { label: 'GROUP', value: name },
        { label: 'ASSIGNED', value: t ? `${t.assignedStudents} ${t.assignedStudents === 1 ? 'student' : 'students'}` : '—' },
        { label: 'TICKED', value: `${count}` }
      ]}
    >
      <PageHead
        title="Assign students"
        subtitle={t ? `${name} · ${termLabel(t.academicTerm)} · ${t.assignedStudents} assigned now` : 'Normal students in a study group.'}
        actions={
          <Link className="btn" to={listLink}>
            <i className="ic ic-list" aria-hidden="true" />
            All templates
          </Link>
        }
      />

      <ErrorSummary ref={summaryRef} fieldErrors={[]} messages={[serverError]} />

      {template.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load the template</b>
            <span>{template.error}</span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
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

      {t && (
        <>
          {results && (
            <Window
              title={`Last assignment · ${results.length} ${results.length === 1 ? 'student' : 'students'}`}
              icon="check"
              bodyClassName="win-b col"
            >
              <DataTable label="Assignment results" columns={resultColumns} rows={results} getRowKey={(r) => r.student?._id} />
            </Window>
          )}

          <Window
            title={`Sessions and seats · ${sessions.length}`}
            icon="cal"
            bodyClassName="win-b col"
            footer={
              <span className="mut">
                {seats.status === 'error'
                  ? 'Seats could not be loaded. The server still checks them when you assign.'
                  : fewest !== null
                    ? `The fullest session has ${fewest} ${fewest === 1 ? 'seat' : 'seats'} left. Students already in this group keep their seat.`
                    : 'Loading seats…'}
              </span>
            }
          >
            {sessions.length === 0 ? (
              <p className="mut">This template has no sessions. Add courses to it first.</p>
            ) : (
              <ul className="as-sessions" aria-label="Template sessions">
                {sessions.map((s) => (
                  <li key={String(s.slotId)}>
                    <span className={`chip ${SLOT_STYLE[s.type]?.chip || ''}`}>{SLOT_STYLE[s.type]?.tag || s.type}</span>
                    <b>{sessionName(s.code, s)}</b>
                    <span>{sessionTime(s)}</span>
                    {s.live ? (
                      <span className={slotLeft(s.live) < count ? 'chip red' : 'mut'}>
                        {slotLeft(s.live)} of {s.live.maxCapacity} seats left
                      </span>
                    ) : (
                      seats.status === 'ready' && <span className="chip red">Session no longer exists</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {fewest !== null && count > fewest && (
              <div className="alert warn" role="status">
                <i className="ic ic-warn" aria-hidden="true" />
                <span>
                  {count} students are ticked, but a session has only {fewest} {fewest === 1 ? 'seat' : 'seats'} left. Students already in this group
                  don&apos;t need a new seat; if the others don&apos;t fit, nobody is assigned.
                </span>
              </div>
            )}
          </Window>

          <Window
            title={`${t.major} semester ${t.semester} normal students`}
            icon="user"
            bodyClassName="win-b col"
            footer={
              <span className="mut" aria-live="polite">
                {students.status === 'loading'
                  ? 'Loading…'
                  : students.status === 'error'
                    ? 'Not loaded'
                    : `${shown.length} of ${students.data.length} shown · ${count} ticked`}
              </span>
            }
          >
            <div className="row wrap as-tools">
              <Field
                id="as-search"
                label="Search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Student ID (53-11010), name or email"
                autoComplete="off"
                className="as-search"
              />
              <Field
                id="as-paste"
                label="Tick by student ID"
                as="textarea"
                rows={2}
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                placeholder="53-11010, 53-11011 (paste a list)"
                help={pasteNote || 'Paste IDs from a sheet, then press Tick IDs.'}
                className="as-paste"
              />
              <button
                type="button"
                className="btn"
                style={{ alignSelf: 'flex-start', marginTop: 26 }}
                onClick={addPasted}
                disabled={students.status !== 'ready'}
              >
                <i className="ic ic-check" aria-hidden="true" />
                Tick IDs
              </button>
            </div>

            {students.status === 'error' ? (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>Could not load the students. {students.error}</span>
              </div>
            ) : (
              <DataTable
                label="Normal students who can join this group"
                className="as-table"
                columns={columns}
                rows={shown}
                getRowKey={(s) => s.id}
                sort={sort}
                onSort={toggleSort}
                loading={students.status === 'loading'}
                emptyTitle={query ? 'No matches' : 'No students'}
                emptyMessage={
                  query
                    ? 'Try another name or ID.'
                    : `No active normal student is in ${t.major} semester ${t.semester}. Only those students can join this group.`
                }
              />
            )}
          </Window>

          <div className="row as-actions">
            <button type="button" className="btn pri" onClick={askAssign} disabled={submitting || students.status !== 'ready'}>
              <i className="ic ic-user" aria-hidden="true" />
              {submitting ? 'Assigning…' : `Assign ${count} ${count === 1 ? 'student' : 'students'} to tutorial ${t.groupNumber}`}
            </button>
            <button type="button" className="btn" onClick={() => setSelected(new Set())} disabled={count === 0 || submitting}>
              <i className="ic ic-x" aria-hidden="true" />
              Clear ticks
            </button>
            <Link className="btn" to={backTo}>
              Back to the template
            </Link>
            <span className="help as-note" role="status">
              {count === 0
                ? 'Tick students in the list, or paste their IDs above.'
                : moving.length > 0
                  ? `${moving.length} of them ${moving.length === 1 ? 'moves' : 'move'} here from ${fromGroups.length === 1 ? 'group' : 'groups'} ${fromGroups.join(', ')}.`
                  : `${plural(count, 'student', 'students')} ticked; nobody moves from another group.`}
            </span>
          </div>
        </>
      )}
      {confirming && t && (
        <Modal title={`Assign ${plural(count, 'student', 'students')}?`} icon="user" onClose={() => setConfirming(false)} busy={submitting}>
          <dl className="dl">
            <dt>Group</dt>
            <dd>{name}</dd>
            <dt>Term</dt>
            <dd>{termLabel(t.academicTerm)}</dd>
          </dl>
          {showStatus ? (
            <ul style={{ margin: 0, paddingLeft: 22 }}>
              {joining.length > 0 && <li>{plural(joining.length, 'student joins', 'students join')} a group for the first time.</li>}
              {moving.length > 0 && (
                <li>
                  <b>
                    {plural(moving.length, 'student moves', 'students move')} from {fromGroups.length === 1 ? 'group' : 'groups'} {fromGroups.join(', ')}
                  </b>
                  . Their old seats are freed.
                </li>
              )}
              {staying.length > 0 && (
                <li>
                  {staying.length === 1 ? '1 student is already in this group and only gets' : `${staying.length} students are already in this group and only get`} the
                  latest version of its schedule.
                </li>
              )}
            </ul>
          ) : (
            <p style={{ margin: 0 }}>Every ticked student gets this group&apos;s schedule. Students already in another group this term are moved, and their old seats are freed.</p>
          )}
          {fewest !== null && count > fewest && (
            <div className="alert warn" role="status">
              <i className="ic ic-warn" aria-hidden="true" />
              <span>
                A session has only {plural(fewest, 'seat', 'seats')} left. If the students who need a new seat don&apos;t fit, nobody is assigned.
              </span>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={submitting} data-autofocus>
              Cancel
            </button>
            <span className="sp" />
            <button type="button" className="btn pri" onClick={handleAssign} disabled={submitting}>
              <i className="ic ic-user" aria-hidden="true" />
              {submitting ? 'Assigning…' : `Assign ${plural(count, 'student', 'students')}`}
            </button>
          </div>
        </Modal>
      )}
      <Toast message={toast} onClose={closeToast} duration={8000} />
    </Shell>
  );
}