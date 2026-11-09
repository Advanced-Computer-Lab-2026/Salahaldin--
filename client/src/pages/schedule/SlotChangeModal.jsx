import { useRef, useState } from 'react';
import Modal from '../../components/ui/Modal.jsx';
import Field from '../../components/ui/Field.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { slotChangeRequestsApi } from '../../services/slotChangeRequestsApi.js';
import { SLOT_STYLE } from '../../utils/offerings.js';

// The server keeps up to 500 characters of the note (PREFERENCE_NOTE_MAX).
const NOTE_MAX = 500;

// "Group 1" for a lecture (its lecture group), "Tutorial 23" / "Lab 23" otherwise.
const sessionGroup = (slot) => (slot.type === 'Lecture' ? `Group ${slot.groupNumber}` : `${slot.type} ${slot.groupNumber}`);

// req 40: an Advising Student asks for one assigned lecture, tutorial or lab of their completed schedule to be
// changed, with an optional note (for example a preferred group or day). This only sends the request: the slot
// stays as it is until an Advisor or Coordinator approves a replacement.
//
// <SlotChangeModal course={{ _id, courseCode, courseName }} slot={{ slotId, type, groupNumber, day, startTime, endTime, room }}
//                  termId={academicTermId} onClose={() => ...} onSent={(request) => ...} />
export default function SlotChangeModal({ course, slot, termId, onClose, onSent }) {
  const [note, setNote] = useState('');
  const [serverError, setServerError] = useState('');
  const [sending, setSending] = useState(false);
  const summaryRef = useRef(null);

  const what = `${course.courseCode} ${slot.type.toLowerCase()}`;

  const submit = async (event) => {
    event.preventDefault();
    if (sending) return;
    setServerError('');
    setSending(true);
    try {
      const request = await slotChangeRequestsApi.create({
        courseId: course._id,
        type: slot.type,
        slotId: slot.slotId,
        preferenceNote: note.trim(),
        academicTermId: termId
      });
      onSent(request);
    } catch (err) {
      setServerError(err.message);
      setSending(false);
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  return (
    <Modal title={`Request a change · ${what}`} icon="file" onClose={onClose} busy={sending} className="sc-modal">
      <form className="col sc-form" onSubmit={submit} noValidate>
        <ErrorSummary ref={summaryRef} title="The request was not sent" messages={[serverError]} />

        <dl className="dl">
          <dt>Course</dt>
          <dd>
            {course.courseCode} · {course.courseName}
          </dd>
          <dt>Type</dt>
          <dd>
            <span className={`chip ${SLOT_STYLE[slot.type]?.chip || ''}`.trim()}>{slot.type}</span>
          </dd>
          <dt>Current slot</dt>
          <dd>
            {[sessionGroup(slot), slot.day, slot.startTime ? `${slot.startTime}–${slot.endTime}` : null, slot.room]
              .filter(Boolean)
              .join(' · ')}
          </dd>
        </dl>

        <div className="col" style={{ gap: 4 }}>
          <Field
            id="sc-note"
            label="Preference note (optional)"
            as="textarea"
            value={note}
            maxLength={NOTE_MAX}
            help="You can name a group or a day that suits you better."
            placeholder="For example: tutorial 5 on Sunday, or any group that isn't on Thursday."
            data-autofocus
            onChange={(event) => setNote(event.target.value.slice(0, NOTE_MAX))}
          />
          <span className="help sc-count" aria-live="polite">
            {note.length} / {NOTE_MAX}
          </span>
        </div>

        <div className="alert info">
          <i className="ic ic-file lg" aria-hidden="true" />
          <span>
            Your schedule does not change now. Your advisor or the coordinator reviews the request and, if they approve it, picks the new
            slot. You can send one request per slot at a time.
          </span>
        </div>

        <div className="row sc-actions">
          <button type="button" className="btn" onClick={onClose} disabled={sending}>
            Cancel
          </button>
          <span className="sp" />
          <button type="submit" className="btn pri" disabled={sending}>
            <i className="ic ic-check" aria-hidden="true" />
            {sending ? 'Sending…' : 'Send request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
