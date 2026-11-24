import { useEffect, useRef, useState } from 'react';
import Window from '../../components/ui/Window.jsx';
import BuilderSlotsModal from './BuilderSlotsModal.jsx';
import { draftSchedulesApi } from '../../services/draftSchedulesApi.js';
import { SHORT_DAY } from '../../utils/swap.js';

const TYPES = ['Lecture', 'Tutorial', 'Lab'];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export function useOfferingTypes(studentId, termId, courses) {
  const [types, setTypes] = useState({});
  const asked = useRef(new Set());
  const alive = useRef(true);
  const ids = courses.map((c) => c.id).filter(Boolean).join(',');

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    ids
      .split(',')
      .filter((id) => id && !asked.current.has(id))
      .forEach((id) => {
        asked.current.add(id);
        draftSchedulesApi
          .courseSlots(studentId, termId || undefined, id)
          .then((data) => {
            const found = TYPES.filter((type) => (data?.groups || []).some((g) => g.type === type));
            if (alive.current) setTypes((current) => ({ ...current, [id]: found }));
          })
          .catch(() => {
            asked.current.delete(id);
            if (alive.current) setTypes((current) => ({ ...current, [id]: null }));
          });
      });
  }, [studentId, termId, ids]);

  return types;
}

export function missingSlots(courses, types) {
  return courses.reduce((sum, course) => {
    const offered = types[course.id];
    if (!Array.isArray(offered)) return sum;
    return sum + offered.filter((type) => !course.parts?.[type]).length;
  }, 0);
}

function partCell(course, type, offered) {
  const part = course.parts?.[type];
  if (part) {
    return (
      <span className="sbc-pt">
        {type} {part.groupNumber ?? '?'}
        {part.day && (
          <span className="sub">
            {SHORT_DAY[part.day] || part.day} {part.startTime}
          </span>
        )}
      </span>
    );
  }
  if (Array.isArray(offered) && !offered.includes(type)) return <span className="sbc-pt na">No {type.toLowerCase()}</span>;
  if (!Array.isArray(offered)) return <span className="sbc-pt na">—</span>;
  return <span className="sbc-pt miss">Not chosen</span>;
}

export default function BuilderCourses({
  studentId,
  draft,
  types,
  name,
  editable,
  canEdit,
  busy,
  lockedText,
  pending,
  requestPath,
  onRemove,
  onChanged,
  onReloadDraft,
  title = 'DRAFT_COURSES.DB',
  bare = false
}) {
  const [slotsFor, setSlotsFor] = useState(null);
  const canChange = editable && canEdit;

  const table = (
    <div className="tbl sbc-tbl">
      <div className="th sbc-grid" aria-hidden="true">
        <span>Course</span>
        <span className="sbc-num">Hours</span>
        <span>Lecture</span>
        <span>Tutorial</span>
        <span>Lab</span>
        <span />
      </div>
      {draft.courses.map((course) => {
        const offered = types[course.id];
        const tags = [course.name, course.mandatory ? 'mandatory' : null, course.type === 'Huma' ? 'humanities' : null].filter(Boolean).join(' · ');
        return (
          <div key={course.id || course.code} className="tr ro sbc-grid">
            <span>
              <span className="nm">{course.code}</span>
              <span className="sub">{tags}</span>
            </span>
            <span className="sbc-num">{course.hours ?? '—'}</span>
            {TYPES.map((type) => (
              <span key={type} className="sbc-cell">
                <span className="sbc-k">{type}</span>
                {partCell(course, type, offered)}
              </span>
            ))}
            <span className="sbc-act">
              <button type="button" className="btn sm" aria-haspopup="dialog" onClick={() => setSlotsFor(course)} disabled={Boolean(busy)}>
                {canChange ? 'Slots…' : 'View slots…'}
              </button>
              {canChange && !course.mandatory && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => onRemove(course)}
                  disabled={Boolean(busy)}
                  aria-label={`Remove ${course.code} from the draft`}
                >
                  <i className="ic ic-x" aria-hidden="true" />
                  Remove
                </button>
              )}
            </span>
          </div>
        );
      })}
      {draft.courses.length === 0 && (
        <div className="emp3">
          <i className="ic ic-file lg" aria-hidden="true" />
          <span>No courses yet. Choose the mandatory courses below first, then add other eligible courses.</span>
        </div>
      )}
    </div>
  );

  const pendingOf = (course) => (pending || []).find((r) => String(r.course?.id) === String(course.id));
  const pendingRequest = slotsFor ? pendingOf(slotsFor) : null;

  return (
    <>
      {bare ? (
        table
      ) : (
        <Window
          title={title}
          icon="cal"
          bodyClassName={null}
          footer={
            <>
              <span aria-live="polite">
                {plural(draft.courses.length, 'course', 'courses')} · {draft.hours} credit hours
              </span>
              <span className="sp" />
              {canChange && <span className="mut">Mandatory courses can't be removed here: request a removal on Advising details.</span>}
            </>
          }
        >
          {table}
        </Window>
      )}
      {slotsFor && (
        <BuilderSlotsModal
          studentId={studentId}
          termId={draft.termId}
          course={slotsFor}
          name={name}
          locked={!canChange}
          lockedText={lockedText}
          pending={pendingRequest ? { type: pendingRequest.currentSlot?.type, submittedAt: pendingRequest.submittedAt } : null}
          requestTo={pendingRequest ? requestPath(pendingRequest.id) : null}
          onChanged={onChanged}
          onReloadDraft={onReloadDraft}
          onClose={() => setSlotsFor(null)}
        />
      )}
    </>
  );
}
