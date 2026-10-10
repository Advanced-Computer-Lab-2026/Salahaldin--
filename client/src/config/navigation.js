export const ROLE_LABELS = {
  normalStudent: 'Normal Student',
  advisingStudent: 'Advising Student',
  advisor: 'Advisor',
  coordinator: 'Coordinator',
  administrator: 'Administrator'
};

// Role chip colours, exactly as THEME.md section 8.
export const ROLE_CHIPS = {
  normalStudent: 'blue',
  advisingStudent: 'amber',
  advisor: 'green',
  coordinator: 'violet',
  administrator: 'ink'
};

const ROLE_KEYS = {
  NormalStudent: 'normalStudent',
  AdvisingStudent: 'advisingStudent',
  Advisor: 'advisor',
  Coordinator: 'coordinator',
  Administrator: 'administrator'
};

export const NAVIGATION = {
  normalStudent: [
    { label: 'My schedule', to: '/student/schedule', icon: 'cal' },
    { label: 'Group swap', to: '/student/swap', icon: 'list' },
    { label: 'Alerts', to: '/alerts', icon: 'bell' },
    { label: 'Profile', to: '/profile', icon: 'id' }
  ],
  advisingStudent: [
    { label: 'Overview', to: '/advising/overview', icon: 'home' },
    { label: 'Preferences', to: '/advising/preferences', icon: 'list' },
    { label: 'Academic history', to: '/advising/history', icon: 'book' },
    { label: 'Wallet & extra hours', to: '/advising/wallet', icon: 'coin' },
    { label: 'Alerts', to: '/alerts', icon: 'bell' },
    { label: 'Profile', to: '/profile', icon: 'id' }
  ],
  advisor: [
    { label: 'Advising students', to: '/advisor/students', icon: 'user' },
    { label: 'Schedule builder', to: '/advisor/schedule-builder', icon: 'cal' },
    { label: 'Plans & requests', to: '/advisor/plans', icon: 'grad' },
    { label: 'Alerts', to: '/alerts', icon: 'bell' },
    { label: 'Profile', to: '/profile', icon: 'id' }
  ],
  coordinator: [
    { label: 'Pending work', to: '/coordinator/pending', icon: 'grid' },
    { label: 'Schedule templates', to: '/coordinator/templates', icon: 'cal' },
    { label: 'Requests inbox', to: '/coordinator/inbox', icon: 'inbox' },
    { label: 'People', to: '/coordinator/people', icon: 'user' },
    { label: 'History & finance', to: '/coordinator/history', icon: 'file' },
    { label: 'Alerts', to: '/alerts', icon: 'bell' },
    { label: 'Profile', to: '/profile', icon: 'id' }
  ],
  administrator: [
    { label: 'Academic terms', to: '/admin/terms', icon: 'clock' },
    { label: 'Course catalogue', to: '/admin/courses', icon: 'book' },
    { label: 'Offerings', to: '/admin/offerings', icon: 'cal' },
    { label: 'People', to: '/admin/people', icon: 'user' },
    { label: 'History & finance', to: '/admin/history', icon: 'file' },
    { label: 'Alerts', to: '/alerts', icon: 'bell' },
    { label: 'Profile', to: '/profile', icon: 'id' }
  ]
};

export function getRoleKey(user) {
  return ROLE_KEYS[user?.role] || null;
}

export function getHomePath(roleKey) {
  return NAVIGATION[roleKey]?.[0]?.to || '/login';
}