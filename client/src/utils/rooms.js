// Exam rooms (exam timetabling): the same rules as server/controllers/RoomsController.js (readRoomInput), checked in
// the browser first so the Administrator sees every problem before saving. The server checks them again.

export const MAX_CODE_LENGTH = 30;
export const MAX_BUILDING_LENGTH = 40;
export const MIN_CAPACITY = 1;
export const MAX_CAPACITY = 1000;
// Letters, digits, spaces and . - ( ) /: "Exam Hall 1", "C7.01", "D1.001", "H12".
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 .\-()/]*$/;

export const collapseSpaces = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

// Natural order, ignoring case: H2 before H10, like the server's list order.
const natural = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'en', { numeric: true, sensitivity: 'base' });
export const byCode = (a, b) => natural(a.code, b.code);
// Building first (rooms without one last), then code: the order GET /api/rooms returns.
export const byBuildingThenCode = (a, b) => {
  if (!a.building !== !b.building) return a.building ? -1 : 1;
  return natural(a.building, b.building) || byCode(a, b);
};

export const isActiveRoom = (room) => room.isActive !== false;

export const EMPTY_ROOM_FORM = { code: '', building: '', capacity: '' };

export const roomToForm = (room) => ({
  code: room.code || '',
  building: room.building || '',
  capacity: room.capacity == null ? '' : String(room.capacity)
});

// Every problem with the form, keyed by field. rooms (optional) is the loaded list, so a code already in use
// (ignoring case) shows before the server answers 409. roomId is the room being edited, which may keep its own code.
export function validateRoom(form, rooms = [], roomId = null) {
  const errors = {};
  const code = collapseSpaces(form.code);
  if (!code) errors.code = 'Enter the room code, like H12 or Exam Hall 1.';
  else if (code.length > MAX_CODE_LENGTH) errors.code = `The room code can be at most ${MAX_CODE_LENGTH} characters.`;
  else if (!CODE_PATTERN.test(code)) errors.code = 'Use only letters, digits, spaces and . - ( ) /, starting with a letter or digit, like C7.01.';
  else {
    const taken = rooms.find((r) => r._id !== roomId && natural(r.code, code) === 0);
    if (taken) errors.code = `There is already a room ${taken.code}${taken.isActive === false ? ' (inactive: reactivate it instead)' : ''}.`;
  }

  const building = collapseSpaces(form.building);
  if (building.length > MAX_BUILDING_LENGTH) errors.building = `The building can be at most ${MAX_BUILDING_LENGTH} characters.`;

  const capacity = String(form.capacity ?? '').trim();
  if (!capacity) errors.capacity = 'Enter the number of exam seats.';
  else if (!/^\d+$/.test(capacity) || Number(capacity) < MIN_CAPACITY || Number(capacity) > MAX_CAPACITY) {
    errors.capacity = `Exam seats must be a whole number from ${MIN_CAPACITY} to ${MAX_CAPACITY}.`;
  }
  return errors;
}

// The fields of the form that differ from the saved room, ready to PATCH. Building "" clears it.
export function changedRoomFields(form, room) {
  const out = {};
  const code = collapseSpaces(form.code);
  if (code !== room.code) out.code = code;
  const building = collapseSpaces(form.building);
  if (building !== (room.building || '')) out.building = building || null;
  if (Number(form.capacity) !== room.capacity) out.capacity = Number(form.capacity);
  return out;
}

export const formToRoom = (form) => ({
  code: collapseSpaces(form.code),
  building: collapseSpaces(form.building) || null,
  capacity: Number(form.capacity)
});

export const seats = (n) => `${Number(n || 0).toLocaleString('en-US')} ${n === 1 ? 'seat' : 'seats'}`;
