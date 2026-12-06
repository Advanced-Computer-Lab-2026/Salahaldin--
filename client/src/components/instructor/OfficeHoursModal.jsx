import { useRef, useState } from 'react';
import Modal from '../ui/Modal.jsx';
import Field from '../ui/Field.jsx';
import ErrorSummary from '../ui/ErrorSummary.jsx';
import WhatHappens from '../paper/WhatHappens.jsx';
import { officeHoursApi } from '../../services/instructor.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { DAYS } from '../../utils/offerings.js';
import { SLOT_LENGTHS, officeHourProblems, plural, slotsIn } from '../../utils/instructor.js';

const ORDER = ['day', 'startTime', 'endTime', 'location', 'slotMinutes', 'note'];
const LABELS = { day: 'Day', startTime: 'Start', endTime: 'End', location: 'Location', slotMinutes: 'Slot length', note: 'Note' };
const fieldId = (key) => `oh-${key}`;

export default function OfficeHoursModal({ hours, teaching, teachingKnown, others, onClose, onSaved }) {
  const editing = Boolean(hours);
  const booked = editing ? (hours.bookings || []).length : 0;
  const locked = booked > 0;
  const [form, setForm] = useState(() => ({
    day: hours?.day || '',
    startTime: hours?.startTime || '',
    endTime: hours?.endTime || '',
    location: hours?.location || '',
    slotMinutes: hours?.slotMinutes ? String(hours.slotMinutes) : '15',
    note: hours?.note || ''
  }));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef(null);

  const set = (key) => (event) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: '' }));
  };

  const count = slotsIn(form);
  const fits = count > 0 && !officeHourProblems(form, [], []).slotMinutes;

  const save = async (event) => {
    event.preventDefault();
    if (busy) return;
    const problems = officeHourProblems(form, teaching, others);
    setErrors(problems);
    setServerError('');
    if (Object.keys(problems).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    const body = {
      day: form.day,
      startTime: form.startTime,
      endTime: form.endTime,
      location: form.location.trim(),
      slotMinutes: Number(form.slotMinutes),
      note: form.note.trim()
    };
    setBusy(true);
    try {
      const saved = editing
        ? await officeHoursApi.update(hours.id, locked ? { location: body.location, note: body.note } : body)
        : await officeHoursApi.create(body);
      onSaved(saved, body);
    } catch (err) {
      setServerError(cleanMessage(err.message));
      setBusy(false);
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const fieldErrors = ORDER.filter((k) => errors[k]).map((k) => ({ id: fieldId(k), text: `${LABELS[k]}: ${errors[k]}` }));
  const lockHelp = locked ? `${plural(booked, 'student has', 'students have')} booked, so the day, times and slot length stay as they are.` : undefined;

  const happens = editing
    ? [
        { kind: 'y', text: 'Students see the new details straight away' },
        locked
          ? { kind: 'd', text: `The ${plural(booked, 'booking', 'bookings')} stay as they are` }
          : { kind: 'd', text: 'Nobody has booked yet, so no booking changes' }
      ]
    : [
        { kind: 'y', text: 'Students will see these hours and can book a slot.' },
        fits
          ? { kind: 'd', text: `${plural(count, 'slot', 'slots')} of ${form.slotMinutes} minutes` }
          : { kind: 'd', text: 'Each slot is booked by one student' }
      ];

  return (
    <Modal title={editing ? 'Edit office hours' : 'Post office hours'} onClose={onClose} busy={busy}>
      <form className="col oh-form" onSubmit={save} noValidate>
        <ErrorSummary ref={summaryRef} fieldErrors={fieldErrors} messages={[serverError]} />
        <div className="oh-grid">
          <Field id={fieldId('day')} label="Day" as="select" value={form.day} onChange={set('day')} error={errors.day} disabled={locked} data-autofocus>
            <option value="">Pick a day</option>
            {DAYS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Field>
          <Field
            id={fieldId('slotMinutes')}
            label="Slot length"
            as="select"
            value={form.slotMinutes}
            onChange={set('slotMinutes')}
            error={errors.slotMinutes}
            disabled={locked}
          >
            {SLOT_LENGTHS.map((m) => (
              <option key={m} value={String(m)}>
                {m} minutes
              </option>
            ))}
          </Field>
          <Field
            id={fieldId('startTime')}
            label="Start"
            type="time"
            step={300}
            value={form.startTime}
            onChange={set('startTime')}
            error={errors.startTime}
            disabled={locked}
          />
          <Field
            id={fieldId('endTime')}
            label="End"
            type="time"
            step={300}
            value={form.endTime}
            onChange={set('endTime')}
            error={errors.endTime}
            disabled={locked}
          />
        </div>
        {lockHelp && <p className="help u-m-0">{lockHelp}</p>}
        <Field
          id={fieldId('location')}
          label="Location"
          value={form.location}
          onChange={set('location')}
          error={errors.location}
          placeholder="e.g. C3.201"
          autoComplete="off"
        />
        <Field
          id={fieldId('note')}
          as="textarea"
          rows={2}
          label="Note (optional)"
          help="Shown to students next to these hours."
          value={form.note}
          onChange={set('note')}
          error={errors.note}
        />
        {!teachingKnown && <p className="help u-m-0">Your teaching slots could not load, so only the server checks these hours against them.</p>}
        <WhatHappens items={happens} />
        <div className="row mdl-f">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={busy}>
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Post office hours'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
