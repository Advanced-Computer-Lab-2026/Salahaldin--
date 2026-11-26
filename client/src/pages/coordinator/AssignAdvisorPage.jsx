import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import NextBox from '../../components/paper/NextBox.jsx';
import Rolodex from '../../components/paper/Rolodex.jsx';
import { Pane, Split } from '../../components/requests/Decide.jsx';
import { studentsApi } from '../../services/studentsApi.js';
import { advisorsApi } from '../../services/advisorsApi.js';
import { academicTermsApi } from '../../services/academicTermsApi.js';
import { normalizeAdvisorHistory } from '../../utils/advisorHistory.js';
import { useAdvisorLoads, studentsText } from '../../utils/useAdvisorLoads.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { formatDate } from '../../utils/formatDate.js';
import '../../components/requests/Decide.css';
import './AssignAdvisorPage.css';

const sameId = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);
const sortName = (advisor) => (advisor.fullName || '').replace(/^Dr\.?\s+/i, '').toLowerCase();
const first = (name) => String(name || '').split(/\s+/)[0] || 'the student';

function termOf(date, terms) {
  if (!date) return null;
  const t = new Date(date).getTime();
  const hit = terms.find((term) => term.termStart && term.termEnd && new Date(term.termStart).getTime() <= t && t <= new Date(term.termEnd).getTime());
  return hit ? `${hit.season} ${hit.year}` : null;
}

function span(from, to) {
  const a = formatDate(from);
  const b = formatDate(to);
  const year = b.slice(-4);
  return `${a.endsWith(year) ? a.slice(0, -5) : a} to ${b}`;
}

export default function AssignAdvisorPage() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState({ status: 'loading', student: null, advisors: [], error: null });
  const [terms, setTerms] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setPage({ status: 'loading', student: null, advisors: [], error: null });
    setSelectedId('');
    Promise.all([studentsApi.detail(studentId, options), advisorsApi.list(options)])
      .then(([student, list]) => {
        const advisors = Array.isArray(list) ? list : [];
        setHistory(normalizeAdvisorHistory(student.advisorHistory, advisors));
        setPage({ status: 'ready', student, advisors, error: null });
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setPage({ status: 'error', student: null, advisors: [], error: err });
      });
    academicTermsApi
      .list(options)
      .then((list) => setTerms(Array.isArray(list) ? list : []))
      .catch(() => {});
    return () => controller.abort();
  }, [studentId, reloadKey]);

  const { student, advisors } = page;
  const isAdvising = student?.role === 'AdvisingStudent';
  const ready = page.status === 'ready' && isAdvising;
  const current = ready ? student.assignedAdvisor : null;
  const currentId = current?.id;
  const name = first(student?.fullName);

  const assignable = useMemo(
    () => advisors.filter((a) => a.isActive && a.inAdvisingSystem).sort((a, b) => sortName(a).localeCompare(sortName(b))),
    [advisors]
  );
  const [loads] = useAdvisorLoads(assignable.map((a) => a.id), reloadKey);
  const pastTerm = useMemo(() => {
    const out = {};
    (student?.advisorHistory || []).forEach((entry) => {
      const id = entry.advisor?.id ?? entry.advisor?._id ?? entry.advisor;
      if (entry.unassignedAt && id && !sameId(id, currentId)) out[String(id)] = termOf(entry.assignedAt, terms) || out[String(id)] || 'earlier';
    });
    return out;
  }, [student, terms, currentId]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = assignable.filter((a) => !query || `${a.fullName} ${a.gucEmail}`.toLowerCase().includes(query));
    return [...list.filter((a) => !sameId(a.id, currentId)), ...list.filter((a) => sameId(a.id, currentId))];
  }, [assignable, search, currentId]);
  const canPick = assignable.length;
  const selected = assignable.find((a) => sameId(a.id, selectedId)) || null;

  const closeConfirm = useCallback(() => {
    setConfirming(false);
    setSaveError('');
  }, []);

  const save = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      const result = await advisorsApi.assign(student.id, selected.id);
      const assignedAdvisor = result?.student?.assignedAdvisor || { id: selected.id, fullName: selected.fullName, gucEmail: selected.gucEmail };
      const nextHistory = Array.isArray(result?.advisorHistory) ? result.advisorHistory : student.advisorHistory;
      setPage((prev) => ({ ...prev, student: { ...prev.student, assignedAdvisor, advisorHistory: nextHistory } }));
      setHistory(normalizeAdvisorHistory(nextHistory, advisors));
      setSelectedId('');
      setConfirming(false);
      setToast(`${assignedAdvisor.fullName} is now ${name}'s advisor. Both advisors were emailed.`);
    } catch (err) {
      setSaveError(cleanMessage(err.message));
      if (err.status === 409 || err.status === 404) setReloadKey((k) => k + 1);
    } finally {
      setSaving(false);
    }
  };

  const closeToast = useCallback(() => setToast(''), []);
  const back = `/coordinator/people/${studentId}`;
  const cards = history.map((entry) => ({
    tab: entry.unassignedAt ? termOf(entry.assignedAt, terms) || 'Earlier' : 'Current',
    title: entry.fullName,
    lines: [entry.gucEmail],
    when: entry.unassignedAt ? span(entry.assignedAt, entry.unassignedAt) : `Since ${formatDate(entry.assignedAt)} · now`
  }));

  return (
    <Shell path={['COORDINATOR', 'PEOPLE', student?.fullName || 'STUDENT', 'ADVISOR']} backTo={back} help="Pick the new advisor from the list. Nothing else about the student changes.">
      <PageHead
        title={current || !ready ? 'Change advisor' : 'Assign advisor'}
        subtitle={
          ready
            ? [
                student.fullName,
                student.studentId,
                [student.major, student.currentSemester].filter((v) => v != null).join(' '),
                current ? `now advised by ${current.fullName}` : 'no advisor yet'
              ]
                .filter(Boolean)
                .join(' · ')
            : 'Choose the advisor of an advising student.'
        }
        box={
          ready && (
            <NextBox turn={false} icon="check">
              Their schedule, requests, plans and advisor history are kept.
            </NextBox>
          )
        }
      />

      {page.status === 'loading' && (
        <p className="px" role="status">
          Loading the student and the advisors
          <span className="cur" />
        </p>
      )}

      {page.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">{page.error.status === 404 || page.error.status === 400 ? 'Student not found' : 'Could not load this page'}</b>
            <span>{cleanMessage(page.error.message)}</span>
            {page.error.status !== 404 && page.error.status !== 400 && (
              <div>
                <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {page.status === 'ready' && !isAdvising && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Only advising students have an advisor</b>
            <span>{student.fullName} is a normal student, so no advisor can be assigned.</span>
          </div>
        </div>
      )}

      {ready && (
        <Split>
          <section className="win aa-win" aria-label="New advisor">
            <div className="tbar aa-bar">
              <span className="srchw">
                <i className="ic ic-search" aria-hidden="true" />
                <input
                  className="srchin"
                  type="search"
                  aria-label="Search advisors by name or GUC email"
                  placeholder="Search advisors by name or GUC email"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </span>
            </div>
            <div className="rescap" aria-live="polite">
              <b>
                {canPick} {canPick === 1 ? 'advisor can' : 'advisors can'} be assigned
              </b>
            </div>
            {shown.length ? (
              <div className="aa-list" role="radiogroup" aria-label="New advisor">
                {shown.map((a) => {
                  const isCurrent = sameId(a.id, currentId);
                  const on = sameId(a.id, selectedId);
                  const note = isCurrent ? 'Current advisor' : pastTerm[String(a.id)] ? `Their advisor in ${pastTerm[String(a.id)]}` : '';
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={`aa-row ${on ? 'on' : ''}`.trim()}
                      disabled={isCurrent || saving}
                      onClick={() => {
                        setSelectedId(a.id);
                        setSaveError('');
                      }}
                    >
                      <span className="aa-dot" aria-hidden="true" />
                      <span className="aa-who">
                        <span className="nm">{a.fullName}</span>
                        <span className="sub">{a.gucEmail}</span>
                      </span>
                      <span className="mut">{studentsText(loads[a.id])}</span>
                      <span>{note}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mut aa-empty">{search.trim() ? 'No advisor matches this search.' : 'No active advisor is in the advising system yet.'}</p>
            )}
            {saveError && !confirming && (
              <div className="alert" role="alert">
                <i className="ic ic-warn lg" aria-hidden="true" />
                <span>{saveError} Nothing was changed.</span>
              </div>
            )}
            <div className="formf aa-go">
              <button type="button" className="btn" onClick={() => navigate(back)}>
                Cancel
              </button>
              {selected ? (
                <button
                  type="button"
                  className="btn pri"
                  aria-haspopup="dialog"
                  disabled={saving}
                  onClick={() => {
                    setSaveError('');
                    if (current) setConfirming(true);
                    else save();
                  }}
                >
                  {current ? `Change to ${selected.fullName}…` : `Assign ${selected.fullName}`}
                </button>
              ) : (
                <>
                  <span className="why">
                    <i className="ic ic-warn" aria-hidden="true" />
                    Pick an advisor from the list
                  </span>
                  <button type="button" className="btn pri" disabled>
                    {current ? 'Change advisor…' : 'Assign advisor'}
                  </button>
                </>
              )}
            </div>
          </section>

          <Pane title="Advisor history">
            <Rolodex label="Advisor history" cards={cards} empty="No advisor has been assigned yet." />
          </Pane>
        </Split>
      )}

      {confirming && selected && current && (
        <Modal title={`Change ${name}’s advisor?`} icon="user" onClose={closeConfirm} busy={saving}>
          <span>
            From {current.fullName} to {selected.fullName}. Both are emailed. Nothing else about {name} changes.
          </span>
          {saveError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Could not change the advisor</b>
                <span>{saveError} Nothing was changed.</span>
              </div>
            </div>
          )}
          <div className="row aa-mgo">
            <button type="button" className="btn" onClick={closeConfirm} disabled={saving} data-autofocus>
              Go back
            </button>
            <button type="button" className="btn pri" onClick={save} disabled={saving}>
              {saving ? 'Changing…' : 'Change advisor'}
            </button>
          </div>
        </Modal>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
