import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import WeeklyCalendar from '../ui/WeeklyCalendar.jsx';
import { cellKey, isGroup, officeSessions, openLabel, teachingSessions, tutorialCellKey, classPath } from '../../utils/instructor.js';
import './TeachingWeek.css';

const keyOf = (cell) => cellKey(cell.querySelector('b')?.textContent, cell.querySelector('.wk-m')?.textContent);

export default function TeachingWeek({ label, slots, hours, compact = false }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const sessions = useMemo(() => [...teachingSessions(slots), ...officeSessions(hours)], [slots, hours]);
  const links = useMemo(() => new Map(slots.filter(isGroup).map((s) => [tutorialCellKey(s), { to: classPath(s), label: openLabel(s) }])), [slots]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    wrap.querySelectorAll('.wk-s').forEach((cell) => {
      const link = links.get(keyOf(cell));
      if (link) {
        cell.classList.add('tw-go');
        cell.setAttribute('role', 'link');
        cell.setAttribute('tabindex', '0');
        cell.setAttribute('aria-label', link.label);
      }
      const box = cell.parentElement;
      if (cell.querySelector('b')?.textContent === 'Office hours') box?.classList.add('tw-oh');
    });
  }, [sessions, links, compact]);

  const open = (event) => {
    const cell = event.target.closest?.('.wk-s');
    const link = cell && links.get(keyOf(cell));
    if (!link) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    navigate(link.to, { state: { from: 'schedule' } });
  };

  return (
    <div ref={wrapRef} className="tw" onClick={open} onKeyDown={open}>
      <WeeklyCalendar label={label} sessions={sessions} compact={compact} />
      <p className="tw-key mut">
        <span className="tw-sw lec" aria-hidden="true" />
        Lecture
        <span className="tw-sw t" aria-hidden="true" />
        Tutorial
        <span className="tw-sw l" aria-hidden="true" />
        Lab
        <span className="tw-sw oh" aria-hidden="true" />
        Office hours
        <span className="tw-tip">Click a class to see its students.</span>
      </p>
    </div>
  );
}
