// What each notification type means on the Alerts page (req 5, the student events of req 117, the Advisor events
// of req 119, the Coordinator events of req 120 and the advising deadline reminders of req 121): a readable
// label, the category it is filtered under, and the page it opens. `type` is the trigger event the server stores
// (Notification.type, e.g. "ScheduleReadyForReview"). Unknown types still show, under "Other", with no link.
//
// Student categories follow the requirement: group swaps, advising schedule review and slot-change decisions,
// schedule processing or reopening, extra hours, payments, deferred charges and refunds, graduation-plan decisions
// and exit-exam decisions. The Coordinator's (req 120) reuse them, so the filter separates a submitted graduation
// plan, an exit-exam request, extra-hours and financial-reversal work, and mandatory-course removals (Requests).
// Links only point at pages that exist; add one here when its page is built.

export const CATEGORIES = {
  swap: 'Swaps',
  schedule: 'Schedule',
  slot: 'Slot changes',
  money: 'Extra hours & payments',
  plan: 'Graduation plan',
  exam: 'Exit exam',
  students: 'Advising students',
  reminders: 'Deadline reminders',
  requests: 'Requests',
  friends: 'Friends',
  exams: 'Exams',
  appointments: 'Appointments',
  other: 'Other'
};

// A student's own schedule page: normal and advising students each have one.
const mySchedule = (roleKey) => (roleKey === 'normalStudent' ? '/student/schedule' : '/advising/schedule');

// Sprint 3: office-hour appointments open the reader's own appointments page.
const APPOINTMENT_PAGES = {
  normalStudent: '/student/appointments',
  advisingStudent: '/advising/appointments',
  advisor: '/advisor/appointments',
  coordinator: '/coordinator/appointments'
};
const appointments = (roleKey) => APPOINTMENT_PAGES[roleKey] || null;

const TYPES = {
  // Normal students: group-based whole-schedule swaps.
  SwapRequestAvailable: { label: 'Swap request open', category: 'swap', to: () => '/student/swap' },
  SwapCompleted: { label: 'Swap completed', category: 'swap', to: () => '/student/swap' },
  SwapExpired: { label: 'Swap expired', category: 'swap', to: () => '/student/swap' },
  SwapWithdrawn: { label: 'Swap withdrawn', category: 'swap', to: () => '/student/swap' },

  // Both student roles (Sprint 3): a friend request received, and one I sent that was accepted.
  FriendRequestReceived: { label: 'Friend request', category: 'friends', to: () => '/friends' },
  FriendRequestAccepted: { label: 'Friend request accepted', category: 'friends', to: () => '/friends' },

  // Advising students: the schedule through review, processing and reopening.
  ScheduleReadyForReview: { label: 'Schedule ready for review', category: 'schedule', to: mySchedule },
  ScheduleProcessed: { label: 'Schedule processed', category: 'schedule', to: mySchedule },
  ScheduleReopened: { label: 'Schedule reopened', category: 'schedule', to: mySchedule },

  // A slot-change decision changes the schedule, so it opens the schedule (there is no request page yet).
  SlotChangeDecision: { label: 'Slot-change decision', category: 'slot', to: mySchedule },

  // Extra hours and their money.
  ExtraHoursDecision: { label: 'Extra-hours decision', category: 'money', to: () => '/advising/extra-hours' },
  PaymentReceived: { label: 'Payment received', category: 'money', to: () => '/advising/extra-hours' },
  PaymentFailed: { label: 'Payment failed', category: 'money', to: () => '/advising/extra-hours' },
  DeferredCharge: { label: 'Deferred charge', category: 'money', to: () => '/advising/extra-hours' },
  Refund: { label: 'Refund', category: 'money', to: () => '/advising/wallet' },

  // No student page for these yet (req 114, req 115).
  GraduationPlanDecision: { label: 'Graduation-plan decision', category: 'plan' },
  ExitExamDecision: { label: 'Exit-exam decision', category: 'exam' },

  // Advisors (req 119): a new advising student, and their students' slot-change requests, which open the Advisor's
  // slot-change list (Plans & requests) where the request is.
  AdvisorAssigned: { label: 'New advising student', category: 'students', to: () => '/advisor/students?advisor=me' },
  SlotChangeSubmitted: { label: 'Slot-change request', category: 'slot', to: () => '/advisor/plans/slot-changes' },
  SlotChangeWithdrawn: { label: 'Slot-change request withdrawn', category: 'slot', to: () => '/advisor/plans/slot-changes' },
  // req 87: the Coordinator rejected an extra-hours request the Advisor sent; Plans & requests lists it.
  ExtraHoursRequestRejected: { label: 'Extra-hours request rejected', category: 'money', to: () => '/advisor/plans' },
  // req 109: the Coordinator decided an exit-exam request the Advisor sent; it is on the student's Graduation tab.
  ExitExamRequestDecided: { label: 'Exit-exam request decided', category: 'exam', to: () => '/advisor/students?advisor=me' },

  // Coordinators (req 120): work waiting for their decision. The Requests inbox lists the removal requests and has
  // its own Extra hours tab. There is no Coordinator page yet for submitted graduation plans (req 111), exit-exam
  // requests or financial reversals, so those have no link.
  GraduationPlanSubmitted: { label: 'Graduation plan submitted', category: 'plan' },
  ExitExamActionRequired: { label: 'Exit-exam request', category: 'exam' },
  MandatoryRemovalActionRequired: { label: 'Mandatory-course removal request', category: 'requests', to: () => '/coordinator/inbox' },
  ExtraHoursActionRequired: { label: 'Extra-hours request', category: 'money', to: () => '/coordinator/inbox/extra-hours' },
  FinancialReversalActionRequired: { label: 'Financial reversal', category: 'money' },

  // req 121: DeadlineReminderService reminds Advisors (their own open schedules) and Coordinators (how many are
  // open) once a day in the last week before the advising deadline. An Advisor lands on their own students;
  // the Coordinator on the people list.
  DeadlineReminder: {
    label: 'Advising deadline reminder',
    category: 'reminders',
    to: (roleKey) => (roleKey === 'advisor' ? '/advisor/students?advisor=me' : roleKey === 'coordinator' ? '/coordinator/people' : null)
  },
  OfferingsMissing: { label: 'Offerings missing', category: 'other', to: () => '/admin/offerings' },
  TermCreated: { label: 'Term created', category: 'other', to: () => '/admin/terms' },

  // Both student roles (Sprint 3: exam timetabling). No student exam page yet, so no link.
  ExamTimetablePublished: { label: 'Exam timetable published', category: 'exams' },
  ExamMoved: { label: 'Exam moved', category: 'exams' },
  SecondChanceAdded: { label: 'Second-chance midterm', category: 'exams' },
  SecondChanceRemoved: { label: 'Second-chance midterm removed', category: 'exams' },

  // Office-hour appointments (Sprint 3), for students and their hosts (Advisors and Coordinators).
  AppointmentRequested: { label: 'Appointment requested', category: 'appointments', to: appointments },
  AppointmentApproved: { label: 'Appointment approved', category: 'appointments', to: appointments },
  AppointmentRejected: { label: 'Appointment not approved', category: 'appointments', to: appointments },
  AppointmentCancelled: { label: 'Appointment cancelled', category: 'appointments', to: appointments },
  AppointmentCancellationRequested: { label: 'Cancellation requested', category: 'appointments', to: appointments },
  AppointmentCancellationDecision: { label: 'Cancellation answered', category: 'appointments', to: appointments },
  AppointmentRescheduled: { label: 'Appointment changed', category: 'appointments', to: appointments },
  AppointmentOutcome: { label: 'Appointment recorded', category: 'appointments', to: appointments },
  AppointmentReminder: { label: 'Appointment tomorrow', category: 'appointments', to: appointments },
  AppointmentAdvisorChanged: { label: 'Advisor changed: rebook', category: 'appointments', to: appointments },
  AppointmentAdvisorReassigned: { label: 'New advisor: office hours', category: 'appointments', to: appointments }
};

// "ScheduleReadyForReview" -> "Schedule ready for review", for types not listed above.
const fallbackLabel = (type = '') => {
  const words = type.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// The server sends a cancelled deferred charge (req 102, notifyDeferredChargeCancelled) with the same type as a new
// one, DeferredCharge; only its message tells them apart ("EGP 2000 was removed from your … installment."). Without
// this a cancellation would read "Deferred charge", as if the student now owed the money.
const isCancelledCharge = (n) => n.type === 'DeferredCharge' && /\bremoved from\b/i.test(n.message || '');

export function describeNotification(notification, roleKey) {
  const known = TYPES[notification.type];
  return {
    label: isCancelledCharge(notification) ? 'Deferred charge cancelled' : known?.label || fallbackLabel(notification.type),
    category: known?.category || 'other',
    to: known?.to?.(roleKey) || null
  };
}
