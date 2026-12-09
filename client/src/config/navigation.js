export const ROLE_LABELS = {
  normalStudent: 'Normal Student',
  advisingStudent: 'Advising Student',
  advisor: 'Advisor',
  coordinator: 'Coordinator',
  administrator: 'Administrator',
  instructor: 'Instructor'
};

export const ROLE_CHIPS = {
  normalStudent: 'blue',
  advisingStudent: 'amber',
  advisor: 'green',
  coordinator: 'violet',
  administrator: 'ink',
  instructor: 'plain'
};

const ROLE_KEYS = {
  NormalStudent: 'normalStudent',
  AdvisingStudent: 'advisingStudent',
  Advisor: 'advisor',
  Coordinator: 'coordinator',
  Administrator: 'administrator',
  Instructor: 'instructor'
};

// Both student roles (Sprint 3). The count is the friend requests received; a friend's page is /friends/:userId.
const FRIENDS = { label: 'Friends', to: '/friends', icon: 'users', count: 'friendRequests' };

// Sprint 3: office-hour appointments. Students book them; Advisors and Coordinators publish hours and answer.
const APPOINTMENTS = (to) => ({ label: 'Appointments', to, icon: 'clock' });
const HOST_APPOINTMENTS = (base) => ({
  label: 'Appointments',
  to: `${base}/appointments`,
  icon: 'clock',
  base: [`${base}/appointments`, `${base}/office-hours`],
  count: 'appointments',
  subs: [
    { label: 'Requests & upcoming', to: `${base}/appointments`, count: 'appointments' },
    { label: 'My office hours', to: `${base}/office-hours` }
  ]
});

const PROFILE = { group: 'Account', items: [{ label: 'Profile', to: '/profile', icon: 'id', base: ['/profile'] }] };

export const MENUS = {
  normalStudent: [
    {
      group: 'My term',
      items: [
        {
          label: 'My schedule',
          to: '/student/schedule',
          icon: 'cal',
          subs: [
            { label: 'Weekly schedule', to: '/student/schedule' },
            { label: 'Registered courses', to: '/student/schedule#registered-courses', match: ['/student/schedule/courses'] }
          ]
        },
        { label: 'My exams', to: '/student/exams', icon: 'file' }, // exam timetabling, screen 7
        {
          label: 'Group swap',
          to: '/student/swap',
          icon: 'list',
          count: 'swapAccept',
          subs: [
            { label: 'Swap groups', to: '/student/swap', match: ['/student/swap/new'] },
            { label: 'My swap requests', to: '/student/swap/requests' },
            { label: 'Requests to accept', to: '/student/swap/accept', count: 'swapAccept' }
          ]
        },
        APPOINTMENTS('/student/appointments'),
        FRIENDS
      ]
    },
    PROFILE
  ],
  advisingStudent: [
    {
      group: 'My term',
      items: [
        {
          label: 'My schedule',
          to: '/advising/schedule',
          icon: 'cal',
          base: ['/advising/schedule', '/advising/overview', '/advising/preferences', '/advising/courses'],
          count: 'scheduleReview',
          subs: [
            { label: 'Registered courses', to: '/advising/schedule#registered-courses', match: ['/advising/schedule/courses'] },
            { label: 'My preferences', to: '/advising/preferences' },
            { label: 'Slot changes', to: '/advising/schedule#slot-changes' }
          ]
        },
        { label: 'My exams', to: '/advising/exams', icon: 'file' }, // exam timetabling, screen 7
        {
          label: 'Academic history',
          to: '/advising/history',
          icon: 'book',
          subs: [
            { label: 'Transcript', to: '/advising/history/transcript' },
            { label: 'Graduation plan', to: '/advising/history/graduation' }
          ]
        },
        {
          label: 'Wallet & extra hours',
          to: '/advising/wallet',
          icon: 'coin',
          base: ['/advising/wallet', '/advising/extra-hours'],
          count: 'extraHoursPay',
          subs: [
            { label: 'My wallet', to: '/advising/wallet' },
            { label: 'Extra hours', to: '/advising/extra-hours', count: 'extraHoursPay' },
            { label: 'Payment history', to: '/advising/wallet/history' }
          ]
        },
        APPOINTMENTS('/advising/appointments'),
        FRIENDS
      ]
    },
    PROFILE
  ],
  advisor: [
    {
      group: 'My work',
      items: [
        {
          label: 'Advising students',
          to: '/advisor/students',
          icon: 'user',
          count: 'advisorTurn',
          subs: [
            { label: 'All students', to: '/advisor/students' },
            { label: 'My students', to: '/advisor/students?advisor=me', count: 'advisorMine' }
          ]
        },
        {
          label: 'Schedule builder',
          to: '/advisor/schedule-builder',
          icon: 'cal',
          subs: [
            { label: 'Your turn', to: '/advisor/schedule-builder?view=turn', count: 'advisorTurn' },
            { label: 'All my students', to: '/advisor/schedule-builder' }
          ]
        },
        {
          label: 'Plans & requests',
          to: '/advisor/plans',
          icon: 'grad',
          count: 'advisorPlans',
          subs: [
            { label: 'Extra hours', to: '/advisor/plans', match: ['/advisor/plans/extra-hours'] },
            { label: 'Slot changes', to: '/advisor/plans/slot-changes', count: 'advisorSlots' },
            { label: 'Graduation plans', to: '/advisor/plans/graduation', count: 'advisorReturned' }
          ]
        },
        HOST_APPOINTMENTS('/advisor')
      ]
    },
    { group: 'Recent students', recents: true },
    PROFILE
  ],
  coordinator: [
    {
      group: 'Requests',
      items: [
        {
          label: 'Requests inbox',
          to: '/coordinator/inbox',
          icon: 'inbox',
          count: 'inbox',
          subs: [
            { label: 'Course removals', to: '/coordinator/inbox', match: ['/coordinator/inbox/removals'], count: 'removals' },
            { label: 'Extra hours', to: '/coordinator/inbox/extra-hours', count: 'extraHours' },
            { label: 'Slot changes', to: '/coordinator/inbox/slot-changes', count: 'slotChanges' },
            { label: 'Exit exams', to: '/coordinator/inbox/exit-exams', count: 'exitExams' },
            { label: 'Graduation plans', to: '/coordinator/inbox/plans', count: 'plans' }
          ]
        },
        { label: 'Pending work', to: '/coordinator/pending', icon: 'grid' },
        HOST_APPOINTMENTS('/coordinator')
      ]
    },
    {
      group: 'Manage',
      items: [
        {
          label: 'People',
          to: '/coordinator/people',
          icon: 'user',
          subs: [
            { label: 'Students', to: '/coordinator/people' },
            { label: 'Advisors', to: '/coordinator/people/advisors' }
          ]
        },
        // Exam timetabling: the Coordinator creates the exam periods and generates, fixes and publishes their timetables.
        { label: 'Exam periods', to: '/coordinator/exams', icon: 'clock' },
        {
          label: 'Schedule templates',
          to: '/coordinator/templates',
          icon: 'cal',
          subs: [
            { label: 'All templates', to: '/coordinator/templates' },
            { label: 'Assign students', to: '/coordinator/templates', onlyHere: true, match: [/^\/coordinator\/templates\/[^/]+\/students/] }
          ]
        },
        {
          label: 'History & finance',
          to: '/coordinator/history',
          icon: 'file',
          subs: [
            { label: 'Schedule history', to: '/coordinator/history' },
            { label: 'Financial records', to: '/coordinator/history/finance' }
          ]
        }
      ]
    },
    { group: 'Recent students', recents: true },
    PROFILE
  ],
  administrator: [
    {
      group: 'Catalogue',
      items: [
        {
          label: 'Academic terms',
          to: '/admin/terms',
          icon: 'clock',
          subs: [
            { label: 'All terms', to: '/admin/terms' },
            { label: 'Current term', to: 'current-term' }
          ]
        },
        {
          label: 'Course catalogue',
          to: '/admin/courses',
          icon: 'book',
          subs: [
            { label: 'All courses', to: '/admin/courses' },
            { label: 'Import from CSV', to: '/admin/courses/import' }
          ]
        },
        {
          label: 'Offerings',
          to: '/admin/offerings',
          icon: 'cal',
          count: 'unpublished',
          subs: [
            { label: 'This term', to: '/admin/offerings', count: 'unpublished' },
            { label: 'Copy past term', to: '/admin/offerings/copy' }
          ]
        }
      ]
    },
    {
      // Exam timetabling. The Administrator manages the exam rooms and views the exam timetables (read-only).
      group: 'Exams',
      items: [
        { label: 'Exam timetables', to: '/admin/exams/periods', icon: 'cal' },
        { label: 'Exam rooms', to: '/admin/exams/rooms', icon: 'grid' }
      ]
    },
    {
      group: 'Manage',
      items: [
        {
          label: 'People',
          to: '/admin/people',
          icon: 'user',
          subs: [
            { label: 'Students', to: '/admin/people' },
            { label: 'Staff accounts', to: '/admin/people/staff' }
          ]
        },
        {
          label: 'History & finance',
          to: '/admin/history',
          icon: 'file',
          subs: [
            { label: 'Schedule history', to: '/admin/history' },
            { label: 'Financial records', to: '/admin/history/finance' }
          ]
        }
      ]
    },
    PROFILE
  ],
  instructor: [
    {
      group: 'My teaching',
      items: [
        { label: 'My schedule', to: '/instructor/schedule', icon: 'cal' },
        { label: 'My classes', to: '/instructor/classes', icon: 'list' },
        HOST_APPOINTMENTS('/instructor')
      ]
    },
    PROFILE
  ]
};

export const RECENT_ROLES = ['advisor', 'coordinator'];

export const RECORD_PATH = {
  advisor: (id) => `/advisor/students/${encodeURIComponent(id)}`,
  coordinator: (id) => `/coordinator/people/${encodeURIComponent(id)}`
};

const CRUMB_ALIASES = {
  advisingStudent: { WALLET: '/advising/wallet', OVERVIEW: '/advising/schedule', PREFERENCES: '/advising/preferences' },
  advisor: { PLANS_AND_REQUESTS: '/advisor/plans' },
  coordinator: { HISTORY: '/coordinator/history', STUDENTS: '/coordinator/people', ADVISORS: '/coordinator/people/advisors' },
  administrator: { HISTORY: '/admin/history', STUDENTS: '/admin/people', STAFF: '/admin/people/staff' }
};

export function getRoleKey(user) {
  return ROLE_KEYS[user?.role] || null;
}

export function getHomePath(roleKey) {
  return MENUS[roleKey]?.[0]?.items?.[0]?.to || '/login';
}

const segmentOf = (label) =>
  String(label)
    .toUpperCase()
    .replace(/&/g, 'AND')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

export function crumbTarget(roleKey, segment) {
  const key = segmentOf(segment);
  const alias = CRUMB_ALIASES[roleKey]?.[key];
  if (alias) return alias;
  for (const group of MENUS[roleKey] || []) {
    for (const item of group.items || []) {
      if (segmentOf(item.label) === key) return item.to;
      const sub = (item.subs || []).find((s) => segmentOf(s.label) === key && s.to.startsWith('/'));
      if (sub) return sub.to;
    }
  }
  return null;
}

export function crumbLabel(roleKey, segment) {
  const key = segmentOf(segment);
  for (const group of MENUS[roleKey] || []) {
    for (const item of group.items || []) {
      if (segmentOf(item.label) === key) return item.label.toUpperCase();
    }
  }
  return String(segment).replace(/_/g, ' ').toUpperCase();
}

const parseTo = (to) => {
  const [rest, hash = ''] = to.split('#');
  const [pathname, search = ''] = rest.split('?');
  return { pathname, search: new URLSearchParams(search), hash: hash ? `#${hash}` : '' };
};

const matches = (pattern, pathname) => (pattern instanceof RegExp ? pattern.test(pathname) : pathname === pattern || pathname.startsWith(`${pattern}/`));

export function isMenuPage(roleKey, pathname) {
  return (MENUS[roleKey] || []).some((group) =>
    (group.items || []).some((item) =>
      [item, ...(item.subs || [])].some((link) => typeof link.to === 'string' && link.to.startsWith('/') && parseTo(link.to).pathname === pathname)
    )
  );
}

export function itemActive(item, pathname) {
  return (item.base || [item.to]).some((base) => matches(base, pathname));
}

export function activeSub(item, location) {
  const params = new URLSearchParams(location.search);
  let best = null;
  let bestScore = 0;
  (item.subs || []).forEach((sub, index) => {
    if (!sub.to.startsWith('/')) return;
    const target = parseTo(sub.to);
    let score = 0;
    const queryKeys = [...target.search.keys()];
    if (target.pathname === location.pathname) {
      const queryOk = queryKeys.every((k) => params.get(k) === target.search.get(k));
      if (target.hash) score = location.hash === target.hash ? 300 : 0;
      else if (queryKeys.length) score = queryOk ? 200 : 0;
      else score = 100;
    }
    (sub.match || []).forEach((pattern) => {
      if (matches(pattern, location.pathname)) score = Math.max(score, 400 + String(pattern).length);
    });
    if (score > bestScore) {
      best = index;
      bestScore = score;
    }
  });
  return best;
}
