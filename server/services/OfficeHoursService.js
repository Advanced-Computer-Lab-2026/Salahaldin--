/**
 * Recurring Advisor/Coordinator/Instructor office hours. Wall-clock times use the
 * university timezone; an atomic reservation array prevents overlapping
 * requests from taking the same host's time.
 */

const mongoose = require("mongoose");
const AdvisorOfficeHours = require("../models/AdvisorOfficeHours");

const TIME_ZONE = "Africa/Cairo";
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_BOOKING_NOTICE_MS = DAY_MS;
const MAX_QUERY_DAYS = 366;
const MAX_SLOTS_PER_QUERY = 5000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

function dateKeyParts(dateKey) {
  if (typeof dateKey !== "string" || !DATE_KEY.test(dateKey)) throw httpError(400, "date must use YYYY-MM-DD format.");
  const [year, month, day] = dateKey.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw httpError(400, "date is not a valid calendar date.");
  }
  return { year, month, day };
}

function cairoParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
}

function cairoDateKey(date) {
  const p = cairoParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function cairoWeekday(dateKey) {
  const { year, month, day } = dateKeyParts(dateKey);
  // Noon UTC always remains on the same calendar day in Cairo.
  return new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
}

function localDateTimeToUtc(dateKey, clock) {
  const { year, month, day } = dateKeyParts(dateKey);
  if (typeof clock !== "string" || !CLOCK.test(clock)) throw httpError(400, "time must use 24-hour HH:mm format.");
  const [hour, minute] = clock.split(":").map(Number);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = targetAsUtc;
  // Resolve Cairo's current UTC offset from Intl rather than hard-coding it.
  for (let i = 0; i < 3; i += 1) {
    const p = cairoParts(new Date(candidate));
    const representedAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    candidate += targetAsUtc - representedAsUtc;
  }
  const result = new Date(candidate);
  const actual = cairoParts(result);
  if (actual.year !== year || actual.month !== month || actual.day !== day || actual.hour !== hour || actual.minute !== minute) {
    throw httpError(400, "That local time does not exist in the university timezone.");
  }
  return result;
}

function minuteOfDay(clock) {
  if (typeof clock !== "string" || !CLOCK.test(clock)) return null;
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

function validateWindows(windows) {
  if (!Array.isArray(windows) || windows.length > 42) throw httpError(400, "weeklyWindows must be a list of at most 42 office-hour windows.");
  const normalized = windows.map((window, index) => {
    if (!window || !Number.isInteger(window.dayOfWeek) || window.dayOfWeek < 0 || window.dayOfWeek > 6) {
      throw httpError(400, `weeklyWindows[${index}].dayOfWeek must be 0 (Sunday) through 6 (Saturday).`);
    }
    const start = minuteOfDay(window.startTime);
    const end = minuteOfDay(window.endTime);
    if (start === null || end === null || end <= start) {
      throw httpError(400, `weeklyWindows[${index}] must have valid same-day startTime and endTime values.`);
    }
    if (!Number.isInteger(window.appointmentDurationMinutes) || window.appointmentDurationMinutes < 5 || window.appointmentDurationMinutes > 480) {
      throw httpError(400, `weeklyWindows[${index}].appointmentDurationMinutes must be between 5 and 480.`);
    }
    if (window.appointmentDurationMinutes > end - start) {
      throw httpError(400, `weeklyWindows[${index}] is shorter than its appointment duration.`);
    }
    return {
      dayOfWeek: window.dayOfWeek,
      startTime: window.startTime,
      endTime: window.endTime,
      appointmentDurationMinutes: window.appointmentDurationMinutes,
      _startMinute: start,
      _endMinute: end,
    };
  });

  for (let i = 0; i < normalized.length; i += 1) {
    for (let j = i + 1; j < normalized.length; j += 1) {
      const a = normalized[i], b = normalized[j];
      if (a.dayOfWeek === b.dayOfWeek && a._startMinute < b._endMinute && b._startMinute < a._endMinute) {
        throw httpError(400, "Office-hour windows on the same day cannot overlap.");
      }
    }
  }
  return normalized.map(({ _startMinute, _endMinute, ...window }) => window);
}

function isReservationInsideWindows(reservation, windows, blockedDates) {
  const start = cairoParts(reservation.startAt);
  const end = cairoParts(reservation.endAt);
  const date = `${start.year}-${String(start.month).padStart(2, "0")}-${String(start.day).padStart(2, "0")}`;
  if (blockedDates.includes(date)) return false;
  const weekday = new Date(Date.UTC(start.year, start.month - 1, start.day, 12)).getUTCDay();
  const startMinute = start.hour * 60 + start.minute;
  const endMinute = end.hour * 60 + end.minute;
  return windows.some((window) => {
    const windowStart = minuteOfDay(window.startTime);
    const windowEnd = minuteOfDay(window.endTime);
    return weekday === window.dayOfWeek && windowStart <= startMinute && endMinute <= windowEnd;
  });
}

function publicSchedule(schedule) {
  return {
    hostId: schedule.host,
    officeLocation: schedule.officeLocation,
    weeklyWindows: schedule.weeklyWindows.map((window) => ({
      id: window._id,
      dayOfWeek: window.dayOfWeek,
      startTime: window.startTime,
      endTime: window.endTime,
      appointmentDurationMinutes: window.appointmentDurationMinutes,
    })),
    blockedDates: schedule.blockedDates,
    revision: schedule.revision,
    updatedAt: schedule.updatedAt,
  };
}

async function getForHost(hostId) {
  if (!mongoose.isValidObjectId(hostId)) throw httpError(400, "Invalid host id.");
  return AdvisorOfficeHours.findOne({ host: hostId }).lean();
}

async function getMine(hostId) {
  const schedule = await getForHost(hostId);
  return schedule ? publicSchedule(schedule) : null;
}

async function setMine(hostId, input) {
  const officeLocation = typeof input?.officeLocation === "string" ? input.officeLocation.trim() : "";
  if (!officeLocation || officeLocation.length > 240) throw httpError(400, "officeLocation is required and must be at most 240 characters.");
  const weeklyWindows = validateWindows(input?.weeklyWindows);
  const existing = await AdvisorOfficeHours.findOne({ host: hostId }).exec();
  if (existing) {
    const now = new Date();
    const reservations = existing.reservations || [];
    const futureReservations = reservations.filter((reservation) => new Date(reservation.startAt) > now);
    if (futureReservations.length !== reservations.length) {
      existing.reservations = futureReservations;
      await existing.save();
    }
    const blocked = existing.blockedDates || [];
    const invalidated = futureReservations.some((reservation) => !isReservationInsideWindows(reservation, weeklyWindows, blocked));
    if (invalidated) throw httpError(409, "Office hours cannot be changed while an active appointment falls outside the new hours. Cancel or reschedule that appointment first.");
  }
  const schedule = existing || new AdvisorOfficeHours({ host: hostId, revision: 0 });
  schedule.officeLocation = officeLocation;
  schedule.weeklyWindows = weeklyWindows;
  schedule.revision += 1;
  await schedule.save();
  return publicSchedule(schedule.toObject());
}

async function getAvailability(hostId, from, to, now = new Date()) {
  const fromParts = dateKeyParts(from);
  const toParts = dateKeyParts(to);
  const first = Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day);
  const last = Date.UTC(toParts.year, toParts.month - 1, toParts.day);
  if (last < first) throw httpError(400, "to must be on or after from.");
  const days = Math.floor((last - first) / DAY_MS) + 1;
  if (days > MAX_QUERY_DAYS) throw httpError(400, `Request no more than ${MAX_QUERY_DAYS} days of availability at once.`);

  const schedule = await AdvisorOfficeHours.findOne({ host: hostId }).lean();
  if (!schedule) return [];
  const blocked = new Set(schedule.blockedDates || []);
  const minStart = new Date(now.getTime() + MIN_BOOKING_NOTICE_MS);
  const slots = [];

  for (let day = 0; day < days; day += 1) {
    const date = new Date(first + day * DAY_MS).toISOString().slice(0, 10);
    if (blocked.has(date)) continue;
    const weekday = cairoWeekday(date);
    const windows = schedule.weeklyWindows.filter((window) => window.dayOfWeek === weekday);
    for (const window of windows) {
      const windowStart = minuteOfDay(window.startTime);
      const windowEnd = minuteOfDay(window.endTime);
      const duration = window.appointmentDurationMinutes;
      for (let start = windowStart; start + duration <= windowEnd; start += duration) {
        const startTime = `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`;
        const end = start + duration;
        const endTime = `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
        const startAt = localDateTimeToUtc(date, startTime);
        const endAt = localDateTimeToUtc(date, endTime);
        if (startAt < minStart) continue;
        const reserved = (schedule.reservations || []).some((reservation) =>
          new Date(reservation.startAt) < endAt && new Date(reservation.endAt) > startAt
        );
        if (reserved) continue;
        slots.push({
          date,
          startTime,
          endTime,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          durationMinutes: duration,
          officeLocation: schedule.officeLocation,
          revision: schedule.revision,
        });
        if (slots.length > MAX_SLOTS_PER_QUERY) throw httpError(400, "Availability range contains too many slots. Request a shorter date range.");
      }
    }
  }
  return slots.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

async function reserveSlot(hostId, revision, slot, appointmentId) {
  const result = await AdvisorOfficeHours.updateOne(
    {
      host: hostId,
      revision,
      blockedDates: { $ne: slot.date },
      reservations: { $not: { $elemMatch: { startAt: { $lt: slot.endAt }, endAt: { $gt: slot.startAt } } } },
    },
    { $push: { reservations: { appointment: appointmentId, startAt: slot.startAt, endAt: slot.endAt } } }
  );
  if (result.modifiedCount !== 1) throw httpError(409, "That appointment time was just taken or the host changed their office hours. Choose another time.");
}

async function releaseSlot(hostId, appointmentId, startAt = null) {
  const reservation = { appointment: appointmentId };
  if (startAt) reservation.startAt = new Date(startAt);
  await AdvisorOfficeHours.updateOne({ host: hostId }, { $pull: { reservations: reservation } });
}

async function prunePastReservations(now = new Date()) {
  const result = await AdvisorOfficeHours.updateMany(
    { reservations: { $elemMatch: { startAt: { $lte: now } } } },
    { $pull: { reservations: { startAt: { $lte: now } } } }
  );
  return result.modifiedCount;
}

async function blockDate(hostId, date) {
  dateKeyParts(date);
  const result = await AdvisorOfficeHours.updateOne(
    { host: hostId, blockedDates: { $ne: date } },
    { $addToSet: { blockedDates: date }, $inc: { revision: 1 } }
  );
  if (result.matchedCount === 0) {
    const exists = await AdvisorOfficeHours.exists({ host: hostId });
    if (!exists) throw httpError(404, "Publish your office hours before blocking a date.");
  }
  return getMine(hostId);
}

async function unblockDate(hostId, date) {
  dateKeyParts(date);
  const result = await AdvisorOfficeHours.updateOne(
    { host: hostId, blockedDates: date },
    { $pull: { blockedDates: date }, $inc: { revision: 1 } }
  );
  if (result.matchedCount === 0) {
    const exists = await AdvisorOfficeHours.exists({ host: hostId });
    if (!exists) throw httpError(404, "Office hours not found.");
  }
  return getMine(hostId);
}

async function findSlot(hostId, startAt, now = new Date()) {
  const parsed = new Date(startAt);
  if (typeof startAt !== "string" || Number.isNaN(parsed.getTime())) throw httpError(400, "startAt must be a valid ISO date and time.");
  const date = cairoDateKey(parsed);
  const slots = await getAvailability(hostId, date, date, now);
  const slot = slots.find((candidate) => new Date(candidate.startAt).getTime() === parsed.getTime());
  if (!slot) throw httpError(409, "That time is not available in the host's published office hours, or it is less than 24 hours away.");
  return slot;
}

module.exports = {
  TIME_ZONE,
  MIN_BOOKING_NOTICE_MS,
  cairoDateKey,
  dateKeyParts,
  localDateTimeToUtc,
  minuteOfDay,
  getForHost,
  getMine,
  setMine,
  getAvailability,
  findSlot,
  reserveSlot,
  releaseSlot,
  prunePastReservations,
  blockDate,
  unblockDate,
};
