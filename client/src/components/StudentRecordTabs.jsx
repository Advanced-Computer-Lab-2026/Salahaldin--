import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../state/AuthContext.jsx';
import { getRoleKey } from '../config/navigation.js';
import './StudentRecordTabs.css';

const TABS = {
  details: { label: 'Student details', icon: 'user', path: '' },
  advising: { label: 'Advising details', icon: 'grad', path: '/advising' },
  builder: { label: 'Schedule builder', icon: 'grid', path: '/builder' },
  schedule: { label: 'Schedule', icon: 'cal', path: '/schedule' },
  history: { label: 'History', icon: 'book', path: '/history' },
  transcript: { label: 'Transcript', icon: 'file', path: '/transcript' },
  preferences: { label: 'Preferences', icon: 'list', path: '/preferences' },
  plan: { label: 'Graduation plan', icon: 'clock', path: '/graduation-plan' },
  exam: { label: 'Exit exam', icon: 'file', path: '/exit-exam' },
  activity: { label: 'Schedule history', icon: 'clock', path: '/activity' }
};

const ADVISING_PAGES = ['history', 'transcript', 'preferences'];

function tabsFor(roleKey, id, isAdvising) {
  if (roleKey === 'advisor') {
    const base = `/advisor/students/${id}`;
    // req 103: only the Advisor creates graduation plans. req 108: only the Advisor requests exit exams.
    return ['advising', 'builder', 'schedule', ...ADVISING_PAGES, 'plan', 'exam'].map((key) => ({
      key,
      to: key === 'advising' ? base : `${base}${TABS[key].path}`
    }));
  }
  if (roleKey === 'coordinator') {
    const base = `/coordinator/people/${id}`;
    // req 123: the schedule processing and reopening history of an advising student.
    const keys = isAdvising ? ['details', 'advising', 'builder', 'schedule', ...ADVISING_PAGES, 'activity'] : ['details', 'schedule'];
    return keys.map((key) => ({ key, to: `${base}${TABS[key].path}` }));
  }
  if (roleKey === 'administrator') {
    const base = `/admin/people/${id}`;
    const keys = isAdvising ? ['details', 'advising', 'schedule', 'activity'] : ['details', 'schedule'];
    return keys.map((key) => ({ key, to: `${base}${TABS[key].path}` }));
  }
  return [];
}

export default function StudentRecordTabs({ studentId, current, isAdvising }) {
  const { user } = useAuth();
  const row = useRef(null);
  const tabs = studentId ? tabsFor(getRoleKey(user), studentId, isAdvising) : [];

  useLayoutEffect(() => {
    let alive = true;
    const place = () => {
      const open = alive && row.current?.querySelector('.tab.on');
      if (open && row.current.scrollWidth > row.current.clientWidth) row.current.scrollLeft = Math.max(0, open.offsetLeft - 16);
    };
    place();
    document.fonts?.ready.then(place);
    return () => {
      alive = false;
    };
  }, [current, tabs.length]);

  if (tabs.length < 2) return null;

  return (
    <nav className="tabs record-tabs" aria-label="This student" ref={row}>
      {tabs.map(({ key, to }) => (
        <Link key={key} to={to} className={`tab ${key === current ? 'on' : ''}`.trim()} aria-current={key === current ? 'page' : undefined}>
          <i className={`ic ic-${TABS[key].icon}`} aria-hidden="true" />
          {TABS[key].label}
        </Link>
      ))}
    </nav>
  );
}