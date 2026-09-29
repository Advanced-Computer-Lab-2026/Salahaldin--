export const ROLE_LABELS = {
  normalStudent: 'Normal Student',
  advisingStudent: 'Advising Student',
  advisor: 'Advisor',
  coordinator: 'Coordinator',
  administrator: 'Administrator'
};

export const NAVIGATION = {
  normalStudent: [
    { label: 'My schedule', to: '/student/schedule', icon: 'cal' },
    { label: 'Group swap', to: '/student/swap', icon: 'list' },
    { label: 'Alerts & profile', to: '/profile', icon: 'bell' }
  ],
  advisingStudent: [
    { label: 'Overview', to: '/advising/overview', icon: 'home' },
    { label: 'Preferences', to: '/advising/preferences', icon: 'list' },
    { label: 'Academic history', to: '/advising/history', icon: 'book' },
    { label: 'Wallet & extra hours', to: '/advising/wallet', icon: 'coin' },
    { label: 'Alerts & profile', to: '/profile', icon: 'bell' }
  ],
  advisor: [
    { label: 'Advising students', to: '/advisor/students', icon: 'user' },
    { label: 'Schedule builder', to: '/advisor/schedule-builder', icon: 'cal' },
    { label: 'Plans & requests', to: '/advisor/plans', icon: 'grad' },
    { label: 'Alerts & profile', to: '/profile', icon: 'bell' }
  ],
  coordinator: [
    { label: 'Pending work', to: '/coordinator/pending', icon: 'grid' },
    { label: 'Requests inbox', to: '/coordinator/inbox', icon: 'inbox' },
    { label: 'People', to: '/coordinator/people', icon: 'user' },
    { label: 'History & finance', to: '/coordinator/history', icon: 'file' },
    { label: 'Alerts & profile', to: '/profile', icon: 'bell' }
  ],
  administrator: [
    { label: 'Academic terms', to: '/admin/terms', icon: 'clock' },
    { label: 'Course catalogue', to: '/admin/courses', icon: 'book' },
    { label: 'Offerings', to: '/admin/offerings', icon: 'cal' },
    { label: 'People', to: '/admin/people', icon: 'user' },
    { label: 'History & finance', to: '/admin/history', icon: 'file' },
    { label: 'Alerts & profile', to: '/profile', icon: 'bell' }
  ]
};

export function getRoleKey(user) {
  if (!user) return null;
  if (user.role === 'Student') return user.studentType === 'Advising' ? 'advisingStudent' : 'normalStudent';
  if (user.role === 'Advisor') return 'advisor';
  if (user.role === 'Coordinator') return 'coordinator';
  if (user.role === 'Administrator') return 'administrator';
  return null;
}

export function getHomePath(roleKey) {
  return NAVIGATION[roleKey]?.[0]?.to || '/login';
}