import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Field from '../../components/ui/Field.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ErrorSummary from '../../components/ui/ErrorSummary.jsx';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';
import './RoomsPage.css';
import { useUnsavedChanges } from '../../state/useUnsavedChanges.jsx';
import { roomsApi } from '../../services/roomsApi.js';
import {
  EMPTY_ROOM_FORM,
  MAX_BUILDING_LENGTH,
  MAX_CAPACITY,
  MAX_CODE_LENGTH,
  changedRoomFields,
  formToRoom,
  isActiveRoom,
  roomToForm,
  seats,
  validateRoom
} from '../../utils/rooms.js';

// Exam timetabling, screen 1 (Administrator): add an exam room, or change one (/admin/exams/rooms/:roomId/edit).
// An existing room can also be taken out of use (deactivated) or put back (reactivated); rooms are never deleted,
// because exams keep pointing at them. The same rules as the server are checked as you type; only the changed
// fields are sent on an edit.

const LIST = '/admin/exams/rooms';
const FIELDS = ['code', 'building', 'capacity'];
const FIELD_ID = { code: 'rf-code', building: 'rf-building', capacity: 'rf-capacity' };

export default function RoomFormPage() {
  const { roomId } = useParams();
  const isEdit = Boolean(roomId);
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the list as it was (its search, filters and page), when the room was opened from it.
  const backTo = typeof location.state?.back === 'string' && location.state.back.startsWith(LIST) ? location.state.back : LIST;

  const [rooms, setRooms] = useState({ status: 'loading', data: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [form, setForm] = useState(EMPTY_ROOM_FORM);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState('');
  const [conflict, setConflict] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [toggleError, setToggleError] = useState('');
  const summaryRef = useRef(null);

  // The whole list: the room being edited, and every other code, so a code already in use shows before saving.
  useEffect(() => {
    const controller = new AbortController();
    setRooms((prev) => ({ ...prev, status: 'loading', error: '' }));
    roomsApi
      .list({ signal: controller.signal })
      .then((data) => setRooms({ status: 'ready', data: Array.isArray(data) ? data : [], error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setRooms({ status: 'error', data: [], error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const saved = isEdit ? rooms.data.find((r) => r._id === roomId) || null : null;
  useEffect(() => {
    if (saved) setForm(roomToForm(saved));
  }, [saved]);

  const buildings = useMemo(
    () => [...new Set(rooms.data.map((r) => r.building).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    [rooms.data]
  );

  const errors = useMemo(() => {
    const out = validateRoom(form, rooms.data, roomId || null);
    if (conflict && !out.code) out.code = conflict;
    return out;
  }, [form, rooms.data, roomId, conflict]);
  const changes = saved ? changedRoomFields(form, saved) : null;
  const changeCount = changes ? Object.keys(changes).length : 0;
  const unsaved = useUnsavedChanges(form, 'this room');

  const setField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'code') setConflict('');
    setServerError('');
  };

  const shownErrors = tried ? errors : {};
  const fieldErrors = FIELDS.filter((k) => shownErrors[k]).map((k) => ({ id: FIELD_ID[k], text: shownErrors[k] }));
  const reason = !tried ? '' : isEdit && changeCount === 0 ? 'No changes to save yet.' : fieldErrors.length ? 'Fix the problems above first.' : '';

  const submit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setTried(true);
    setServerError('');
    if (isEdit && changeCount === 0) return;
    if (FIELDS.some((k) => errors[k])) {
      setTimeout(() => summaryRef.current?.focus(), 0);
      return;
    }
    setSubmitting(true);
    try {
      if (isEdit) {
        const updated = await roomsApi.update(roomId, changes);
        navigate(backTo, { replace: true, state: { toast: `Room ${updated?.code || changes.code || saved.code} was updated.` } });
      } else {
        const created = await roomsApi.create(formToRoom(form));
        navigate(LIST, { replace: true, state: { toast: `Room ${created?.code || formToRoom(form).code} was added with ${seats(created?.capacity ?? Number(form.capacity))}.` } });
      }
    } catch (err) {
      setSubmitting(false);
      if (err.status === 409) {
        // The code was taken meanwhile (or differs only in capital letters): show it at the code field.
        setConflict(err.message);
        setTimeout(() => document.getElementById(FIELD_ID.code)?.focus(), 0);
      } else {
        setServerError(`${isEdit ? 'The changes were not saved.' : 'The room was not added.'} ${err.message}`);
        setTimeout(() => summaryRef.current?.focus(), 0);
      }
    }
  };

  // Deactivate or reactivate right away (its own confirmation), separate from the edit fields.
  const toggleActive = async () => {
    setToggling(true);
    setToggleError('');
    try {
      const updated = await roomsApi.update(roomId, { isActive: !isActiveRoom(saved) });
      navigate(backTo, {
        replace: true,
        state: { toast: isActiveRoom(updated) ? `Room ${updated.code} is active again.` : `Room ${updated.code} was deactivated. New timetables will not use it.` }
      });
    } catch (err) {
      setToggling(false);
      setToggleError(err.message);
    }
  };

  const loading = isEdit && rooms.status === 'loading';
  const notFound = isEdit && rooms.status === 'ready' && !saved;
  const loadFailed = rooms.status === 'error';
  const active = saved ? isActiveRoom(saved) : true;

  let body;
  if (loadFailed && isEdit) {
    body = (
      <S3State
        mood="worried"
        action={
          <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        }
      >
        The room could not load. {rooms.error}
      </S3State>
    );
  } else if (notFound) {
    body = (
      <S3State
        title="Room not found"
        action={
          <button type="button" className="btn" onClick={() => navigate(LIST)}>
            Back to rooms
          </button>
        }
      >
        This room does not exist, or the link is wrong. Go back to the list and pick another one.
      </S3State>
    );
  } else if (loading) {
    body = (
      <p className="px" role="status">
        Loading…
      </p>
    );
  } else {
    body = (
      <>
        {isEdit && !active && (
          <div className="notice" role="note">
            <i className="ic ic-warn" aria-hidden="true" />
            This room is inactive: the timetable generator does not use it. Reactivate it below to use it again.
          </div>
        )}
        <ErrorSummary ref={summaryRef} fieldErrors={fieldErrors} messages={[serverError]} />
        <form className="win" id="rform" onSubmit={submit} {...unsaved.formProps} noValidate aria-label={isEdit ? `Edit room ${saved.code}` : 'New room'}>
          <div className="win-t wt">
            <span className="t">Room details</span>
          </div>
          <div className="tf-sec">
            <div>
              <h2>The room</h2>
              <p>Its code as students see it on their exam schedule, and the building it is in.</p>
            </div>
            <div className="g2">
              <Field
                id={FIELD_ID.code}
                label="Room code"
                value={form.code}
                onChange={(e) => setField('code', e.target.value)}
                placeholder="H12"
                autoComplete="off"
                maxLength={MAX_CODE_LENGTH + 10}
                help={`Like H12, C7.01 or Exam Hall 1. At most ${MAX_CODE_LENGTH} characters; capitals do not matter for duplicates.`}
                error={shownErrors.code}
              />
              <Field
                id={FIELD_ID.building}
                label="Building (optional)"
                value={form.building}
                onChange={(e) => setField('building', e.target.value)}
                placeholder="C"
                autoComplete="off"
                list="rf-buildings"
                help={`Pick one in use or type a new one. At most ${MAX_BUILDING_LENGTH} characters.`}
                error={shownErrors.building}
              />
              <datalist id="rf-buildings">
                {buildings.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>
          <div className="tf-sec">
            <div>
              <h2>Exam seats</h2>
              <p>How many students can sit an exam here at once. Several exams can share these seats in one session.</p>
            </div>
            <div className="g2">
              <Field
                id={FIELD_ID.capacity}
                label="Exam seats"
                inputMode="numeric"
                value={form.capacity}
                onChange={(e) => setField('capacity', e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="100"
                autoComplete="off"
                help={`A whole number from 1 to ${MAX_CAPACITY}.${saved && Number(form.capacity) !== saved.capacity ? ` Was ${saved.capacity}.` : ''}`}
                error={shownErrors.capacity}
              />
            </div>
          </div>
        </form>

        <div className="formbar">
          {isEdit && changeCount > 0 && (
            <span className="dirty">
              <b>{changeCount}</b>
              {changeCount === 1 ? 'change' : 'changes'} not saved
            </span>
          )}
          <span className="sp" />
          <button type="button" className="btn" onClick={() => unsaved.guard(() => navigate(backTo))}>
            Cancel
          </button>
          {reason && (
            <span className="why" id="rf-why">
              <i className="ic ic-warn" aria-hidden="true" />
              {reason}
            </span>
          )}
          <button type="submit" form="rform" className="btn pri" disabled={submitting} aria-describedby={reason ? 'rf-why' : undefined}>
            <i className="ic ic-check" aria-hidden="true" />
            {submitting ? 'Saving…' : isEdit ? 'Save room' : 'Add room'}
          </button>
        </div>

        {isEdit && (
          <section className="win rf-use" aria-labelledby="rf-use-title">
            <div className="win-t wt">
              <span className="t" id="rf-use-title">
                {active ? 'Take out of use' : 'Put back in use'}
              </span>
            </div>
            <div className="tf-sec">
              <div>
                <h2>{active ? 'Deactivate' : 'Reactivate'}</h2>
                <p>Rooms are never deleted, because exams keep pointing at them.</p>
              </div>
              <div className="col" style={{ gap: 10, alignItems: 'flex-start' }}>
                <span>
                  {active
                    ? 'A deactivated room stays in the list but the timetable generator stops using it. Exams already placed in it keep it until they are moved or the timetable is generated again.'
                    : 'Reactivating makes the room available to the timetable generator again.'}
                </span>
                <button
                  type="button"
                  className={`btn ${active ? 'dan' : 'ok'}`}
                  onClick={() => {
                    setToggleError('');
                    setConfirmToggle(true);
                  }}
                >
                  <i className={`ic ic-${active ? 'no' : 'check'}`} aria-hidden="true" />
                  {active ? 'Deactivate room' : 'Reactivate room'}
                </button>
              </div>
            </div>
          </section>
        )}
      </>
    );
  }

  return (
    <Shell
      onBack={unsaved.guard}
      path={['ADMINISTRATOR', 'EXAMS', 'EXAM_ROOMS', isEdit ? 'EDIT_ROOM' : 'NEW_ROOM']}
      backTo={backTo}
      help={isEdit ? 'Change the code, building or seats and save. Only the fields you change are sent.' : 'Give the room a code and its exam seats. The building is optional.'}
    >
      <div className="s3">
        <PageHead
          title={isEdit ? (saved ? `Room ${saved.code}` : 'Edit room') : 'New room'}
          chip={saved ? <span className={`chip ${active ? 'green' : ''}`.trim()}>{active ? 'Active' : 'Inactive'}</span> : undefined}
          subtitle={isEdit ? (saved ? [saved.building, seats(saved.capacity)].filter(Boolean).join(' · ') : 'Change an exam room.') : 'Add an exam room the timetable can seat students in.'}
        />
        {body}
      </div>

      {confirmToggle && saved && (
        <Modal title={active ? `Deactivate room ${saved.code}?` : `Reactivate room ${saved.code}?`} icon="warn" onClose={() => !toggling && setConfirmToggle(false)} busy={toggling}>
          <p className="u-m-0">
            {active
              ? `The timetable generator will stop using ${saved.code} (${seats(saved.capacity)}). Exams already placed in it keep it, and show a seat shortfall, until they are moved or the timetable is generated again. You can reactivate it any time.`
              : `The timetable generator will use ${saved.code} (${seats(saved.capacity)}) again from the next generation.`}
          </p>
          {toggleError && (
            <div className="alert" role="alert">
              <i className="ic ic-warn lg" aria-hidden="true" />
              <div className="col" style={{ gap: 4 }}>
                <b className="px">{active ? 'Not deactivated' : 'Not reactivated'}</b>
                <span>{toggleError}</span>
              </div>
            </div>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setConfirmToggle(false)} disabled={toggling} data-autofocus>
              Keep it {active ? 'active' : 'inactive'}
            </button>
            <span className="sp" />
            <button type="button" className={`btn ${active ? 'dan' : 'ok'}`} onClick={toggleActive} disabled={toggling}>
              <i className={`ic ic-${active ? 'no' : 'check'}`} aria-hidden="true" />
              {toggling ? 'Saving…' : active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </Modal>
      )}
      {unsaved.dialog}
    </Shell>
  );
}
