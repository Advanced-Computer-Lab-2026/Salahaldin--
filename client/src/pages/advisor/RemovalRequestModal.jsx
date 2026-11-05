import { useRef, useState } from 'react';
import Modal from '../../components/ui/Modal.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { mandatoryCoursesApi } from '../../services/mandatoryCoursesApi.js';

// The server allows 500 characters for the whole reason it stores, which is "<case prefix>: <typed text>".
const REASON_MAX = 500;
// How much the advisor may type for a case: 500 minus that case's prefix and the ": " after it.
const typedMaxFor = (item) => REASON_MAX - (item.prefix.length + 2);
// req 64: deferral for completed hours needs more than 157 completed credit hours (the server checks it too).
const DEFERRAL_HOURS = 157;

function casesFor(student, failedCount) {
  const name = student.fullName?.split(' ')[0] || 'The student';
  const hours = Number.isFinite(student.completedHours) ? student.completedHours : null;
  return [
    {
      id: 'makeup',
      label: 'Wrong designation: first- or second-makeup eligibility',
      prefix: 'Wrong designation (makeup eligibility)',
      help: `Every student gets a first makeup. A second makeup is only for students with one or two failed courses. ${name} has ${failedCount} failed ${failedCount === 1 ? 'course' : 'courses'}.`
    },
    {
      id: 'hours',
      label: 'Defer: the student completed more than 157 credit hours',
      prefix: 'Defer (more than 157 completed credit hours)',
      help:
        hours === null
          ? 'Completed hours are not known for this student, so this case cannot be used.'
          : hours > DEFERRAL_HOURS
            ? `${name} has completed ${hours} credit hours.`
            : `Not available: ${name} has completed ${hours} credit hours, and this needs more than ${DEFERRAL_HOURS}.`,
      disabled: !(hours > DEFERRAL_HOURS)
    },
    {
      id: 'pairs',
      label: 'Defer: it would put restricted CS, Math or Physics courses in the same term',
      prefix: 'Defer (restricted CS, Math or Physics pair in the same term)',
      help: 'Name the courses it would clash with in the reason.'
    },
    {
      id: 'other',
      label: 'Another reason',
      prefix: 'Another reason',
      help: 'Explain it fully in the reason.'
    }
  ];
}

export default function RemovalRequestModal({ student, candidates, failedCount, onClose, onSent }) {
  const [courseId, setCourseId] = useState('');
  const [caseId, setCaseId] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [sending, setSending] = useState(false);
  const summaryRef = useRef(null);
  const serverRef = useRef(null);

  const cases = casesFor(student, failedCount);
  // Before a case is picked, assume the longest prefix, so the counter never promises more than the server takes.
  const chosenCase = cases.find((item) => item.id === caseId);
  const typedMax = chosenCase ? typedMaxFor(chosenCase) : Math.min(...cases.map(typedMaxFor));
  const course = candidates.find((item) => item.id === courseId);
  const fieldErrors = [
    errors.course && { id: 'removal-course', text: errors.course },
    errors.case && { id: 'removal-case-0', text: errors.case },
    errors.reason && { id: 'removal-reason', text: errors.reason }
  ].filter(Boolean);

  const clearError = (key) => setErrors((current) => ({ ...current, [key]: undefined }));

  const submit = async (event) => {
    event.preventDefault();
    if (sending) return;
    const next = {};
    if (!courseId) next.course = 'Choose the course to remove.';
    if (!caseId) next.case = 'Pick why the course should be removed.';
    if (!reason.trim()) next.reason = 'Write the reason for the coordinator.';
    else if (reason.trim().length > typedMax) {
      next.reason = `Shorten the reason to ${typedMax} characters: the case you picked takes up the rest of the ${REASON_MAX}.`;
    }
    setErrors(next);
    setServerError('');
    if (Object.keys(next).length > 0) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    const chosen = cases.find((item) => item.id === caseId);
    setSending(true);
    try {
      const created = await mandatoryCoursesApi.requestRemoval({
        student: student.id,
        course: courseId,
        case: chosen.id,
        reason: `${chosen.prefix}: ${reason.trim()}`
      });
      onSent(course, created);
    } catch (err) {
      setServerError(err.message);
      setSending(false);
      requestAnimationFrame(() => serverRef.current?.focus());
    }
  };

  return (
    <Modal title="Request removal of a mandatory course" icon="warn" onClose={onClose} busy={sending} className="details-removal">
      <form className="col details-removal-form" onSubmit={submit} noValidate>
        <dl className="dl">
          <dt>Student</dt>
          <dd>{[student.fullName, student.studentId].filter(Boolean).join(' · ')}</dd>
        </dl>

        <ErrorSummary ref={summaryRef} fieldErrors={fieldErrors} />

        <div className="col" style={{ gap: 8 }}>
          <Field
            id="removal-course"
            label="Course"
            as="select"
            value={courseId}
            error={errors.course}
            help="Courses that already have a pending request can't be picked again."
            data-autofocus
            onChange={(event) => {
              setCourseId(event.target.value);
              clearError('course');
            }}
          >
            <option value="">Choose a mandatory course</option>
            {candidates.map((item) => (
              <option key={item.key} value={item.id} disabled={item.pending}>
                {item.code} · {item.name}
                {item.pending ? ' (removal pending)' : ''}
              </option>
            ))}
          </Field>
          {course && (
            <span className="row details-reasons details-removal-why">
              <span className="help">Mandatory because</span>
              {course.reasons.map((item) => (
                <span key={item.text} className={`chip ${item.tone}`}>
                  {item.text}
                </span>
              ))}
              {course.hours !== null && <span className="help">· {course.hours} credit hours</span>}
            </span>
          )}
        </div>

        <fieldset className={`details-cases ${errors.case ? 'err' : ''}`.trim()} aria-describedby={errors.case ? 'removal-case-err' : undefined}>
          <legend>Why should it be removed?</legend>
          {cases.map((item, index) => (
            <label key={item.id} className={`details-case ${caseId === item.id ? 'on' : ''} ${item.disabled ? 'off' : ''}`.trim()}>
              <input
                type="radio"
                id={`removal-case-${index}`}
                name="removal-case"
                value={item.id}
                checked={caseId === item.id}
                disabled={item.disabled}
                onChange={() => {
                  setCaseId(item.id);
                  clearError('case');
                }}
              />
              <b>{item.label}</b>
              <span className="help">{item.help}</span>
            </label>
          ))}
          {errors.case && (
            <span id="removal-case-err" className="msg-err">
              <i className="ic ic-warn" aria-hidden="true" />
              {errors.case}
            </span>
          )}
        </fieldset>

        <div className="col" style={{ gap: 4 }}>
          <Field
            id="removal-reason"
            label="Reason for the coordinator"
            as="textarea"
            value={reason}
            maxLength={typedMax}
            error={errors.reason}
            help="Say what the coordinator needs to check: makeup results, completed hours or which courses clash."
            placeholder="For example: the second makeup applies, so this course should not be mandatory this term."
            onChange={(event) => {
              setReason(event.target.value.slice(0, typedMax));
              clearError('reason');
            }}
          />
          <span className="help details-removal-count" aria-live="polite">
            {reason.length} / {typedMax}
          </span>
        </div>

        <div className="alert warn">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 6 }}>
            <b className="px">What happens</b>
            <span>
              The request goes to a coordinator. {course ? course.code : 'The course'} stays mandatory until a coordinator approves it. If it is
              rejected, it stays mandatory.
            </span>
          </div>
        </div>

        {serverError && (
          <div className="alert" role="alert" tabIndex={-1} ref={serverRef}>
            <i className="ic ic-warn lg" aria-hidden="true" />
            <div className="col" style={{ gap: 6 }}>
              <b className="px">Could not send the request</b>
              <span>{serverError}</span>
              <span>Nothing was sent. Your answers are kept, so you can try again.</span>
            </div>
          </div>
        )}

        <div className="row" style={{ gap: 12 }}>
          <button type="button" className="btn" onClick={onClose} disabled={sending}>
            Cancel
          </button>
          <span className="sp" />
          <button type="submit" className="btn pri" disabled={sending}>
            <i className="ic ic-check" aria-hidden="true" />
            {sending ? 'Sending…' : serverError ? 'Try again' : 'Send request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}