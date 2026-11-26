export const firstName = (name = '') => String(name).trim().split(/\s+/)[0] || '';

const finish = (text) => {
  const clean = String(text || '').trim();
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
};

const lower = (text) => (text ? text.charAt(0).toLowerCase() + text.slice(1) : '');

export function splitStep(step) {
  if (!step || step === 'None') return { who: '', action: '' };
  const match = String(step).match(/^(Advisor|Student|Coordinator) must (.+)$/);
  if (!match) return { who: '', action: String(step) };
  return { who: match[1], action: match[2] };
}

export function nextStep(student, viewer = {}) {
  const { who, action } = splitStep(student?.blockingStep);
  const verb = lower(action.replace(/\.$/, ''));
  const advisor = student?.assignedAdvisor;
  const viewerId = viewer.id;
  if (!who) {
    if (student?.workflowStatus === 'Processed') return { mine: false, text: 'Schedule is final. Nothing waiting.' };
    return { mine: false, text: finish(action) || 'Nothing waiting.' };
  }
  if (who === 'Advisor') {
    if (viewer.role === 'advisor' && advisor?.id && advisor.id === viewerId) return { mine: true, text: finish(verb) };
    if (advisor?.fullName) return { mine: false, text: finish(`Waiting for ${advisor.fullName} to ${verb}`) };
    return { mine: false, text: finish(`No advisor yet. An assigned advisor must ${verb}`) };
  }
  if (who === 'Coordinator') {
    if (viewer.role === 'coordinator') return { mine: true, text: finish(verb) };
    return { mine: false, text: finish(`Waiting for a coordinator to ${verb}`) };
  }
  const name = firstName(student?.fullName) || 'the student';
  return { mine: false, text: finish(`Waiting for ${name} to ${verb}`) };
}

export function pendingLine(types) {
  const list = [...new Set(Array.isArray(types) ? types.filter(Boolean) : [])];
  if (!list.length) return '';
  const words = list.map((type) => lower(String(type)));
  return `+${list.length} pending ${list.length === 1 ? 'request' : 'requests'}: ${words.join(', ')}`;
}
