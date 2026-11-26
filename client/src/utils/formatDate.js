const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const cairoFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function cairoParts(value) {
  const parts = cairoFormatter.formatToParts(new Date(value));
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

const pad = (number) => String(number).padStart(2, '0');
const NONE = '—';
const isDate = (value) => value != null && value !== '' && !Number.isNaN(new Date(value).getTime());

export function formatDate(value) {
  if (!isDate(value)) return NONE;
  const { year, month, day } = cairoParts(value);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatDay(value, now = new Date()) {
  if (!isDate(value)) return NONE;
  const { year, month, day } = cairoParts(value);
  return year === cairoParts(now).year ? `${day} ${MONTHS[month - 1]}` : `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatTime(value) {
  if (!isDate(value)) return NONE;
  const { hour, minute } = cairoParts(value);
  return `${pad(hour)}:${pad(minute)}`;
}

export function formatDateTime(value) {
  if (!isDate(value)) return NONE;
  return `${formatDate(value)} · ${formatTime(value)}`;
}

export function formatRelative(value, now = new Date()) {
  if (!isDate(value)) return NONE;
  const then = cairoParts(value);
  const today = cairoParts(now);
  const days = Math.round(
    (Date.UTC(today.year, today.month - 1, today.day) - Date.UTC(then.year, then.month - 1, then.day)) / 86400000
  );
  if (days === 0) return `Today, ${formatTime(value)}`;
  if (days === 1) return `Yesterday, ${formatTime(value)}`;
  if (days > 1 && days < 7) return `${days} days ago`;
  return formatDate(value);
}