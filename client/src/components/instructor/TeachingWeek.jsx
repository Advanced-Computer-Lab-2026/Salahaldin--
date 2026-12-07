import { useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import WeeklyCalendar from '../ui/WeeklyCalendar.jsx';
import { DAY_NAMES } from '../../utils/appointments.js';
import { cellKey, isGroup, officeSessions, openLabel, range12, teachingSessions, tutorialCellKey, classPath } from '../../utils/instructor.js';
import './TeachingWeek.css';

const CLOCKS = /^(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})$/;

const twelveHour = (el) => {
  const hit = CLOCKS.exec(el.textContent.trim());
  if (hit) el.textContent = range12(hit[1], hit[2]);
};

const keyOf = (cell) => cellKey(cell.querySelector('b')?.textContent, cell.querySelector('.wk-m')?.textContent);
const isOffice = (cell) => /^Office hours/.test(cell.querySelector('b')?.textContent || '');
const classNum = (el, prefix) => Number((el?.className.split(' ').find((c) => c.startsWith(`${prefix}-`)) || '').slice(prefix.length + 1));

function officePick(cell, wrap) {
  const box = cell.parentElement;
  const row = classNum(box, 'wkr');
  const day = wrap.querySelector(`.h.d.wkr-${row}`)?.textContent.trim();
  const full = DAY_NAMES.find((d) => d === day || d.startsWith(day || '-'));
  return { dayOfWeek: DAY_NAMES.indexOf(full), period: classNum(box, 'wka') - 2 };
}

export default function TeachingWeek({ label, slots, hours, compact = false }) {
  const navigate = useNavigate();
  const wrapRef = useRef(null);
  const sessions = useMemo(() => [...teachingSessions(slots), ...officeSessions(hours)], [slots, hours]);
  const links = useMemo(() => new Map(slots.filter(isGroup).map((s) => [tutorialCellKey(s), { to: classPath(s), label: openLabel(s) }])), [slots]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    wrap.querySelectorAll('.wk > span.h small, .wk-t').forEach(twelveHour);
    wrap.querySelectorAll('.wk-s').forEach((cell) => {
      const link = links.get(keyOf(cell));
      if (link) {
        cell.classList.add('tw-go');
        cell.setAttribute('role', 'link');
        cell.setAttribute('tabindex', '0');
        cell.setAttribute('aria-label', link.label);
      }
      if (isOffice(cell)) {
        cell.parentElement?.classList.add('tw-oh');
        cell.classList.add('tw-go');
        cell.setAttribute('role', 'link');
        cell.setAttribute('tabindex', '0');
        cell.setAttribute('aria-label', 'Edit these office hours');
      }
    });
  }, [sessions, links, compact]);

  const open = (event) => {
    const cell = event.target.closest?.('.wk-s');
    if (!cell) return;
    const office = isOffice(cell);
    const link = office ? null : links.get(keyOf(cell));
    if (!office && !link) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (office) navigate('/instructor/office-hours', { state: { pick: officePick(cell, wrapRef.current) } });
    else navigate(link.to, { state: { from: 'schedule' } });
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
        <span className="tw-tip">Click a class to see its students, or office hours to edit them.</span>
      </p>
    </div>
  );
}
