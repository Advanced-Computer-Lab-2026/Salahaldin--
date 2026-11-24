import { SHORT_DAY } from './swap.js';

export const slotName = (slot) => (slot ? `${slot.type || 'Slot'}${slot.groupNumber != null ? ` ${slot.groupNumber}` : ''}` : '—');

export const slotWhen = (slot) =>
  slot?.day ? `${SHORT_DAY[slot.day] || slot.day} ${slot.startTime || ''}${slot.endTime ? `–${slot.endTime}` : ''}`.trim() : '';
