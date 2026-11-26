export const DECISIONS = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
export const SETTLEMENT_OPTIONS = ['Pay Now', 'Next Installment'];
export const SETTLEMENT_STATUSES = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'];
export const NONE = 'none';
export const FILTER_KEYS = ['search', 'advisor', 'decision', 'option', 'status'];

const idOf = (value) => (value && typeof value === 'object' ? String(value._id ?? value.id ?? '') : value ? String(value) : '');

function person(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: idOf(raw),
    fullName: raw.fullName || 'Unknown',
    studentId: raw.studentId || '',
    gucEmail: raw.gucEmail || ''
  };
}

function course(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    id: idOf(raw),
    code: source.courseCode || 'Unknown course',
    name: source.courseName || ''
  };
}

const number = (value) => (Number.isFinite(value) ? value : null);

export function normalizeExtraHoursRequest(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const courses = (Array.isArray(source.courses) ? source.courses : []).map((item, index) => ({
    ...course(item?.course),
    key: `${idOf(item?.course) || 'course'}-${index}`,
    hours: number(item?.hours) ?? number(item?.course?.creditHours),
    costType: item?.costType || ''
  }));
  const cost = (Array.isArray(source.itemizedCost) ? source.itemizedCost : []).map((item) => ({
    id: idOf(item?.course),
    rate: number(item?.ratePerHour),
    subtotal: number(item?.subtotal)
  }));
  const lines = courses.map((item) => {
    const priced = cost.find((entry) => entry.id && entry.id === item.id);
    return { ...item, rate: priced?.rate ?? null, subtotal: priced?.subtotal ?? null };
  });
  return {
    id: idOf(source),
    student: person(source.student),
    advisor: person(source.requestedBy),
    courses: lines,
    hours: lines.reduce((sum, item) => sum + (item.hours || 0), 0),
    checks: (Array.isArray(source.eligibilityChecks) ? source.eligibilityChecks : []).map((check, index) => ({
      key: `${check?.rule || 'check'}-${index}`,
      rule: check?.rule || 'Unnamed check',
      passed: check?.passed === true,
      detail: check?.detail || ''
    })),
    priced: cost.length > 0,
    total: number(source.totalCost),
    decision: source.coordinatorDecision || 'Pending',
    option: source.settlementOption || null,
    status: source.settlementStatus || null,
    note: source.responseNote || '',
    respondedBy: person(source.respondedBy),
    respondedAt: source.respondedAt || null,
    submittedAt: source.createdAt || null
  };
}

export const RATES = { Repeated: 1000, New: 800 };
export const MAX_TOTAL_HOURS = 34;
export const ABOVE_ALLOWANCE = 3;
export const WITHDRAWABLE = (request) => request?.decision === 'Pending' && !request.option && !request.status;

export function withEstimate(request) {
  if (!request || request.priced) return { ...request, estimated: false };
  const courses = request.courses.map((course) => {
    const rate = RATES[course.costType] ?? null;
    return { ...course, rate, subtotal: rate !== null && course.hours !== null ? rate * course.hours : null };
  });
  const known = courses.every((course) => course.subtotal !== null);
  return {
    ...request,
    courses,
    total: known ? courses.reduce((sum, course) => sum + course.subtotal, 0) : null,
    estimated: true
  };
}

export function normalizeExtraHoursDetail(data) {
  return normalizeExtraHoursRequest(data?.request ?? data);
}

export function normalizeExtraHoursList(data) {
  const list = Array.isArray(data?.requests) ? data.requests : Array.isArray(data) ? data : [];
  return list.map(normalizeExtraHoursRequest);
}

const compact = (text) => String(text || '').replace(/\s+/g, '').toLowerCase();

export function filterExtraHours(rows, filters) {
  const search = compact(filters.search);
  return rows.filter((row) => {
    if (search && !compact(row.student?.studentId).includes(search)) return false;
    if (filters.advisor && row.advisor?.id !== filters.advisor) return false;
    if (filters.decision && row.decision !== filters.decision) return false;
    if (filters.option && (filters.option === NONE ? row.option : row.option !== filters.option)) return false;
    if (filters.status && (filters.status === NONE ? row.status : row.status !== filters.status)) return false;
    return true;
  });
}

export function advisorsOf(rows) {
  const seen = new Map();
  rows.forEach((row) => {
    if (row.advisor?.id && !seen.has(row.advisor.id)) seen.set(row.advisor.id, row.advisor.fullName);
  });
  return [...seen.entries()].map(([id, fullName]) => ({ id, fullName })).sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export function formatMoney(amount) {
  return Number.isFinite(amount) ? `EGP ${amount.toLocaleString('en-US')}` : '—';
}

const SETTLEMENT_METHODS = ['Wallet', 'Gateway', 'Deferred'];

export function normalizeSettlements(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .map((item, index) => ({
      id: idOf(item) || `attempt-${index}`,
      method: SETTLEMENT_METHODS.includes(item?.method) ? item.method : 'Gateway',
      status: item?.status || 'Pending',
      amount: number(item?.amount),
      transactionReference: item?.transactionReference || '',
      deferredChargeReference: item?.deferredChargeReference || '',
      installmentLabel: item?.installmentLabel || '',
      dueDate: item?.dueDate || item?.installmentDueDate || null,
      balanceAfter: number(item?.balanceAfter),
      createdAt: item?.createdAt || null,
      reversedAt: item?.reversedAt || null
    }))
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

const isGateway = (attempt) => attempt?.method === 'Gateway';

export function paymentStage(request, settlements) {
  const latest = settlements[0];
  switch (request?.status) {
    case 'Paid':
      return 'paid';
    case 'Deferred to Next Installment':
      return 'deferred';
    case 'Refunded':
      return 'refunded';
    case 'Cancelled':
      return isGateway(latest) && !latest.reversedAt ? 'retry' : 'cancelled';
    case 'Failed':
      return 'retry';
    default:
      if (isGateway(latest) && latest.status === 'Pending') return 'waiting';
      if (isGateway(latest) && (latest.status === 'Failed' || latest.status === 'Cancelled')) return 'retry';
      return 'choose';
  }
}

export const NEEDS_STUDENT = ['choose', 'retry'];

export function settlementOf(settlements, method) {
  return settlements.find((attempt) => (method === 'Deferred' ? attempt.method === 'Deferred' : attempt.method !== 'Deferred' && attempt.status === 'Paid')) || null;
}

const firstOf = (request) => request?.student?.fullName?.split(' ')[0] || 'the student';

export function extraHoursState(request) {
  const name = firstOf(request);
  if (request.decision === 'Withdrawn') return { label: 'Withdrawn', text: 'You withdrew it. The coordinator no longer sees it.' };
  if (request.decision === 'Rejected') {
    const note = String(request.note || '').trim().replace(/\.$/, '');
    return { label: 'Rejected', text: note ? `Rejected: ${note}.` : 'Rejected by the coordinator.' };
  }
  if (request.decision !== 'Approved') return { label: 'Pending', text: 'Waiting for the coordinator to decide.' };
  switch (request.status) {
    case 'Paid':
      return { label: 'Paid', text: `Paid${request.option ? ` by ${request.option.toLowerCase()}` : ''}. The hours are active.` };
    case 'Deferred to Next Installment':
      return { label: request.status, text: `Added to ${name}'s next installment. The hours are active.` };
    case 'Refunded':
      return { label: 'Refunded', text: `Refunded to ${name}'s wallet. The hours were taken back.` };
    case 'Cancelled':
      return { label: 'Cancelled', text: 'Cancelled. The hours were taken back.' };
    case 'Failed':
      return { label: 'Failed', text: `The payment failed. Waiting for ${name} to try again.` };
    default:
      return { label: 'Awaiting Payment Choice', text: `Approved. Waiting for ${name} to choose how to pay.` };
  }
}
