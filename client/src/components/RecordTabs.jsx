import { Link, useNavigate, Navigate, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { getRoleKey } from '../config/navigation.js';
import { useStudentVisit } from '../state/RecentStudents.jsx';
import { RecordSectionContext, useRecordSection } from '../state/recordSection.js';
import { FoldAll, useFold } from './paper/Fold.jsx';
import { useEffect, useId, useRef } from 'react';

const BASES = {
  advisor: '/advisor/students',
  coordinator: '/coordinator/people',
  administrator: '/admin/people'
};

const TABS = {
  overview: { label: 'Overview', icon: 'user', path: '' },
  details: { label: 'Student details', icon: 'user', path: '' },
  progress: { label: 'Progress', icon: 'clock', path: '/progress' },
  schedule: { label: 'Schedule', icon: 'cal', path: '/schedule' },
  records: { label: 'Records', icon: 'book', path: '/records' },
  graduation: { label: 'Graduation', icon: 'grad', path: '/graduation' },
  history: { label: 'Schedule history', icon: 'clock', path: '/history' }
};

function tabKeys(roleKey, isAdvising) {
  if (roleKey === 'advisor') return ['overview', 'schedule', 'records', 'graduation'];
  if (roleKey === 'coordinator') return isAdvising ? ['overview', 'progress', 'schedule', 'records'] : ['overview', 'schedule'];
  if (roleKey === 'administrator') return isAdvising ? ['overview', 'schedule', 'history'] : ['details', 'schedule'];
  return [];
}

export function recordBase(roleKey, id) {
  const base = BASES[roleKey];
  return base && id ? `${base}/${id}` : null;
}

export function recordTo(roleKey, id, tab = 'overview') {
  const base = recordBase(roleKey, id);
  if (!base) return null;
  return `${base}${TABS[tab]?.path ?? ''}`;
}

export function useRecordPaths(studentId) {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  return {
    roleKey,
    overview: recordTo(roleKey, studentId, 'overview'),
    schedule: recordTo(roleKey, studentId, 'schedule'),
    records: recordTo(roleKey, studentId, 'records'),
    graduation: recordTo(roleKey, studentId, 'graduation'),
    history: recordTo(roleKey, studentId, 'history')
  };
}

export function RecordRedirect({ base, to = '', hash = '' }) {
  const { studentId } = useParams();
  const location = useLocation();
  return <Navigate replace to={`${base}/${studentId}${to}${location.search}${location.hash || hash}`} />;
}

// alwaysOpen: a section that is a step of a form (the graduation plan's Exit exam step) never folds shut.
export function RecordSection({ title, id, summary, defaultOpen = true, alwaysOpen = false, children }) {
  const [folded, foldToggle] = useFold(`record.${id}`, defaultOpen);
  const open = alwaysOpen || folded;
  const toggle = alwaysOpen ? undefined : foldToggle;
  const bodyId = useId();
  return (
    <RecordSectionContext.Provider value={{ title, summary, open, toggle, bodyId }}>
      <section className={`rec-sect ${open ? 'open' : 'shut'}`} id={id} aria-label={title}>
        {children}
      </section>
    </RecordSectionContext.Provider>
  );
}

export default function RecordTabs({ studentId, current, isAdvising, student, failedStatus, hidden = false, children }) {
  const { user } = useAuth();
  const section = useRecordSection();
  const roleKey = getRoleKey(user);
  useStudentVisit(section || hidden ? null : studentId, student, failedStatus);
  const keys = tabKeys(roleKey, isAdvising);
  const shown = current === 'overview' && !keys.includes('overview') ? 'details' : current;
  const framed =
    !hidden &&
    !section &&
    Boolean(studentId) &&
    failedStatus !== 404 &&
    failedStatus !== 403 &&
    (Boolean(student) || roleKey === 'advisor') &&
    keys.length >= 2;
  const navRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    let live = true;
    const reveal = () => {
      const nav = navRef.current;
      const on = nav?.querySelector('.tab.on');
      if (!live || !nav || !on) return;
      const right = on.offsetLeft + on.offsetWidth;
      if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth + 8;
      else if (on.offsetLeft < nav.scrollLeft) nav.scrollLeft = Math.max(0, on.offsetLeft - 8);
    };
    reveal();
    document.fonts?.ready.then(reveal);
    const watch = typeof ResizeObserver === 'function' && navRef.current ? new ResizeObserver(reveal) : null;
    watch?.observe(navRef.current);
    return () => {
      live = false;
      watch?.disconnect();
    };
  }, [shown, framed]);

  return (
    <div className={framed ? 'rec-frame' : 'rec-plain'}>
      {framed && (
        <div className="rt-row">
          <label className="rt-sel">
            <span>Section:</span>
            <select aria-label="Section" value={shown} onChange={(event) => navigate(recordTo(roleKey, studentId, event.target.value))}>
              {keys.map((key) => (
                <option key={key} value={key}>
                  {TABS[key].label}
                </option>
              ))}
            </select>
          </label>
          <nav className="rtabs rec-tabs" aria-label="This student" ref={navRef}>
            {keys.map((key) => {
              const on = key === shown;
              return (
                <Link key={key} to={recordTo(roleKey, studentId, key)} className={`tab ${on ? 'on' : ''}`.trim()} aria-current={on ? 'page' : undefined}>
                  <i className={`ic ic-${TABS[key].icon}`} aria-hidden="true" />
                  {TABS[key].label}
                </Link>
              );
            })}
          </nav>
          <span className="rt-end">
            <FoldAll bar={false} />
          </span>
        </div>
      )}
      <div className={framed ? 'rec-body' : 'rec-plain'}>{children}</div>
    </div>
  );
}
