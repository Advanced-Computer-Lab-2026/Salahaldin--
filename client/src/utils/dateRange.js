const DAY = /^\d{4}-\d{2}-\d{2}$/;
const cairoDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);

export const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range…' }
];

export const readRange = (value) => (RANGES.some((r) => r.value === value) ? value : '');
export const readDay = (value) => (DAY.test(value || '') ? value : '');

export function rangeDays(range, from, to, now = new Date()) {
  if (range === 'custom') return { from, to };
  if (range === '7' || range === '30') {
    const start = new Date(now.getTime() - (Number(range) - 1) * 86400000);
    return { from: cairoDay(start), to: '' };
  }
  return { from: '', to: '' };
}

export const todayInCairo = () => cairoDay(new Date());

export function rangeFilter({ range, from, to, onChange, describe }) {
  return {
    key: 'range',
    label: 'Date',
    inline: true,
    value: range,
    options: RANGES,
    chip: (v) => (v === 'custom' ? describe(from, to) : RANGES.find((r) => r.value === v)?.label),
    onChange
  };
}
