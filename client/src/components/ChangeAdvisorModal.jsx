import { useEffect, useMemo, useState } from 'react';
import Modal from './ui/Modal.jsx';
import { advisorsApi } from '../services/advisorsApi.js';
import { academicTermsApi } from '../services/academicTermsApi.js';
import { useAdvisorLoads, studentsText } from '../utils/useAdvisorLoads.js';
import { cleanMessage } from '../utils/cleanMessage.js';
import './ChangeAdvisorModal.css';

const sameId = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);
const sortName = (advisor) => (advisor.fullName || '').replace(/^Dr\.?\s+/i, '').toLowerCase();
const first = (name) => String(name || '').split(/\s+/)[0] || 'the student';

function termOf(date, terms) {
  if (!date) return null;
  const t = new Date(date).getTime();
  const hit = terms.find((term) => term.termStart && term.termEnd && new Date(term.termStart).getTime() <= t && t <= new Date(term.termEnd).getTime());
  return hit ? `${hit.season} ${hit.year}` : null;
}

export default function ChangeAdvisorModal({ student, onClose, onChanged }) {
  const [list, setList] = useState({ status: 'loading', advisors: [], error: '' });
  const [terms, setTerms] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setList((prev) => ({ ...prev, status: 'loading', error: '' }));
    advisorsApi
      .list(options)
      .then((data) => setList({ status: 'ready', advisors: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setList({ status: 'error', advisors: [], error: cleanMessage(err.message) });
      });
    academicTermsApi
      .list(options)
      .then((data) => setTerms(Array.isArray(data) ? data : []))
      .catch(() => {});
    return () => controller.abort();
  }, [reloadKey]);

  const current = student.assignedAdvisor || null;
  const currentId = current?.id;
  const name = first(student.fullName);

  const assignable = useMemo(
    () => list.advisors.filter((a) => a.isActive && a.inAdvisingSystem).sort((a, b) => sortName(a).localeCompare(sortName(b))),
    [list.advisors]
  );
  const [loads] = useAdvisorLoads(
    assignable.map((a) => a.id),
    reloadKey
  );
  const pastTerm = useMemo(() => {
    const out = {};
    (student.advisorHistory || []).forEach((entry) => {
      const id = entry.advisor?.id ?? entry.advisor?._id ?? entry.advisor;
      if (entry.unassignedAt && id && !sameId(id, currentId)) out[String(id)] = termOf(entry.assignedAt, terms) || out[String(id)] || 'earlier';
    });
    return out;
  }, [student, terms, currentId]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const found = assignable.filter((a) => !query || `${a.fullName} ${a.gucEmail}`.toLowerCase().includes(query));
    return [...found.filter((a) => !sameId(a.id, currentId)), ...found.filter((a) => sameId(a.id, currentId))];
  }, [assignable, search, currentId]);
  const selected = assignable.find((a) => sameId(a.id, selectedId)) || null;

  const save = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      const result = await advisorsApi.assign(student.id, selected.id);
      const assignedAdvisor = result?.student?.assignedAdvisor || { id: selected.id, fullName: selected.fullName, gucEmail: selected.gucEmail };
      const advisorHistory = Array.isArray(result?.advisorHistory) ? result.advisorHistory : student.advisorHistory;
      onChanged(
        { ...student, assignedAdvisor, advisorHistory },
        current
          ? `${assignedAdvisor.fullName} is now ${name}'s advisor. Both advisors were emailed.`
          : `${assignedAdvisor.fullName} is now ${name}'s advisor. They were emailed.`
      );
    } catch (err) {
      setSaveError(cleanMessage(err.message));
      setConfirming(false);
      if (err.status === 409 || err.status === 404) setReloadKey((k) => k + 1);
    } finally {
      setSaving(false);
    }
  };

  const title = confirming && selected ? `Change ${name}’s advisor?` : current ? `Change ${name}’s advisor` : `Assign ${name}’s advisor`;

  return (
    <Modal title={title} icon="user" onClose={onClose} busy={saving} className="cam">
      {confirming && selected ? (
        <>
          <span>
            From {current.fullName} to {selected.fullName}. Both are emailed. Their schedule, requests, plans and advisor history are kept.
          </span>
          <div className="row cam-go">
            <button type="button" className="btn" onClick={() => setConfirming(false)} disabled={saving} data-autofocus>
              Go back
            </button>
            <button type="button" className="btn pri" onClick={save} disabled={saving}>
              {saving ? 'Changing…' : 'Change advisor'}
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="mut">
            {current ? `Now advised by ${current.fullName}.` : 'No advisor yet.'} Pick the new advisor. Nothing else about {name} changes.
          </span>
          <span className="srchw cam-s">
            <i className="ic ic-search" aria-hidden="true" />
            <input
              className="srchin"
              type="search"
              aria-label="Search advisors by name or GUC email"
              placeholder="Name or GUC email"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              data-autofocus
            />
          </span>
          {list.status === 'loading' && (
            <p className="px cam-msg" role="status">
              Loading the advisors
              <span className="cur" />
            </p>
          )}
          {list.status === 'error' && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col u-gap-6">
                <b className="px">Could not load the advisors</b>
                <span>{list.error}</span>
                <div>
                  <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                    Try again
                  </button>
                </div>
              </div>
            </div>
          )}
          {list.status === 'ready' &&
            (shown.length ? (
              <div className="aa-list cam-list" role="radiogroup" aria-label="New advisor">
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
              <p className="mut cam-msg">{search.trim() ? 'No advisor matches this search.' : 'No active advisor is in the advising system yet.'}</p>
            ))}
          {saveError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <span>{saveError} Nothing was changed.</span>
            </div>
          )}
          <div className="row cam-go">
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            {selected ? (
              <button
                type="button"
                className="btn pri"
                disabled={saving}
                onClick={() => {
                  setSaveError('');
                  if (current) setConfirming(true);
                  else save();
                }}
              >
                {saving ? 'Assigning…' : current ? `Change to ${selected.fullName}…` : `Assign ${selected.fullName}`}
              </button>
            ) : (
              <>
                <span className="why" id="cam-why">
                  <i className="ic ic-warn" aria-hidden="true" />
                  Pick an advisor from the list
                </span>
                <button type="button" className="btn pri" disabled aria-describedby="cam-why">
                  {current ? 'Change advisor…' : 'Assign advisor'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
