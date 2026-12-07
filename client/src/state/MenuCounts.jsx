import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { loadCurrentTerm } from './useCurrentTerm.js';
import { getRoleKey } from '../config/navigation.js';
import { api } from '../services/api.js';
import { fetchAdvisingStudents } from '../services/advisingStudentsApi.js';
import { extraHoursRequestsApi, slotChangeReviewApi } from '../services/requestsApi.js';
import { graduationPlansApi } from '../services/graduationPlansApi.js';
import { pendingWorkApi } from '../services/pendingWorkApi.js';
import { offeringsApi } from '../services/offeringsApi.js';
import { swapRequestsApi } from '../services/swapRequestsApi.js';
import { friendsApi } from '../services/friendsApi.js';
import { appointmentsApi } from '../services/appointmentsApi.js';
import { splitBlockingStep } from '../config/advisingWorkflow.js';
import { NEEDS_STUDENT, normalizeExtraHoursRequest, normalizeSettlements, paymentStage } from '../utils/extraHours.js';
import { isActive } from '../utils/appointments.js';

const REFRESH_MS = 60 * 1000;
const cacheKey = (userId) => `campusos-counts:${userId}`;

const INBOX_TYPES = {
  'Mandatory Course Removal': 'removals',
  'Extra Hours': 'extraHours',
  'Slot Change': 'slotChanges',
  'Exit Exam': 'exitExams',
  'Graduation Plan': 'plans'
};

const listOf = (data, key) => (Array.isArray(data?.[key]) ? data[key] : Array.isArray(data) ? data : []);

// Friend requests received, for the friends button in the top bar and the Friends menu item (both student roles).
const friendRequests = (options) =>
  friendsApi.list(options).then((data) => ({ friendRequests: data?.counts?.incoming ?? listOf(data, 'incoming').length }));

// Appointment requests and cancellation requests waiting for the host (Advisor or Coordinator), not yet past.
// The same rule as the host's "Waiting for you" list: a request that started without an answer no longer counts.
const appointmentsWaiting = (options) =>
  appointmentsApi.mine(options).then((data) => ({
    appointments: (Array.isArray(data) ? data : []).filter((a) => ['Pending', 'CancellationRequested'].includes(a.status) && isActive(a)).length
  }));

const LOADERS = {
  advisor: (options) => ({
    'advisorTurn advisorMine': fetchAdvisingStudents({ advisor: 'me' }, options).then(({ students }) => ({
      advisorTurn: students.filter((s) => splitBlockingStep(s.blockingStep).who === 'Advisor').length,
      advisorMine: students.length
    })),
    advisorSlots: slotChangeReviewApi
      .list(options)
      .then((data) => ({ advisorSlots: listOf(data, 'requests').filter((r) => r.status === 'Pending').length })),
    advisorReturned: graduationPlansApi
      .list({ status: 'Draft' }, options)
      .then((data) => ({ advisorReturned: listOf(data, 'plans').filter((p) => p.responseNote || p.returnedByCoordinator).length })),
    appointments: appointmentsWaiting(options)
  }),
  coordinator: (options) => ({
    'pending removals extraHours slotChanges exitExams plans inbox': pendingWorkApi.get(options).then((data) => {
      const rows = (data?.groups?.byRequestType || []).filter((g) => INBOX_TYPES[g.type]);
      const out = { pending: 0, removals: 0, extraHours: 0, slotChanges: 0, exitExams: 0, plans: 0 };
      rows.forEach((g) => {
        const n = Number(g.count) || 0;
        out.pending += n;
        if (INBOX_TYPES[g.type]) out[INBOX_TYPES[g.type]] += n;
      });
      out.inbox = out.removals + out.extraHours + out.slotChanges + out.exitExams + out.plans;
      return out;
    }),
    appointments: appointmentsWaiting(options)
  }),
  instructor: (options) => ({
    appointments: appointmentsWaiting(options)
  }),
  administrator: (options) => ({
    unpublished: loadCurrentTerm().then((term) => {
      const id = term?._id || term?.id;
      if (!id) return { unpublished: 0 };
      return offeringsApi
        .list(id, options)
        .then((data) => ({ unpublished: listOf(data, 'offerings').filter((o) => (o.publicationStatus || 'Unpublished') !== 'Published').length }));
    })
  }),
  advisingStudent: (options) => ({
    friendRequests: friendRequests(options),
    scheduleReview: api.get('/users/me', options).then((me) => ({ scheduleReview: me?.workflowStatus === 'Ready for Student Review' ? 1 : 0 })),
    extraHoursPay: extraHoursRequestsApi.mine(options).then((data) => ({
      extraHoursPay: listOf(data, 'requests').filter((raw) => {
        const request = normalizeExtraHoursRequest(raw);
        if (request.decision !== 'Approved') return false;
        return NEEDS_STUDENT.includes(paymentStage(request, normalizeSettlements(raw?.settlements || raw?.paymentAttempts)));
      }).length
    }))
  }),
  normalStudent: (options) => ({
    swapAccept: swapRequestsApi.open(options).then((data) => ({ swapAccept: data?.reason ? 0 : listOf(data, 'requests').length })),
    friendRequests: friendRequests(options)
  })
};

function readCache(userId) {
  try {
    return JSON.parse(sessionStorage.getItem(cacheKey(userId)) || '{}') || {};
  } catch {
    return {};
  }
}

function writeCache(userId, counts) {
  try {
    sessionStorage.setItem(cacheKey(userId), JSON.stringify(counts));
  } catch {
    return;
  }
}

const MenuCountsContext = createContext({ counts: {}, refreshCounts: () => {} });

export function MenuCountsProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || user?._id || '';
  const roleKey = getRoleKey(user);
  const [counts, setCounts] = useState(() => (userId ? readCache(userId) : {}));
  const running = useRef(null);

  const refreshCounts = useCallback(() => {
    const loader = LOADERS[roleKey];
    if (!userId || !loader) return;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    const parts = loader({ signal: controller.signal });
    Object.entries(parts).forEach(([names, promise]) =>
      promise
        .then((values) => {
          if (controller.signal.aborted) return;
          setCounts((current) => {
            const next = { ...current, ...values };
            writeCache(userId, next);
            return next;
          });
        })
        .catch((err) => {
          if (err?.name === 'AbortError' || controller.signal.aborted) return;
          setCounts((current) => {
            const next = { ...current };
            names.split(' ').forEach((key) => delete next[key]);
            writeCache(userId, next);
            return next;
          });
        })
    );
  }, [userId, roleKey]);

  useEffect(() => {
    setCounts(userId ? readCache(userId) : {});
    refreshCounts();
    if (!userId) return undefined;
    const timer = setInterval(refreshCounts, REFRESH_MS);
    const onFocus = () => refreshCounts();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      running.current?.abort();
    };
  }, [userId, refreshCounts]);

  const value = useMemo(() => {
    const all = { ...counts };
    if (all.advisorSlots != null || all.advisorReturned != null) all.advisorPlans = (all.advisorSlots || 0) + (all.advisorReturned || 0);
    return { counts: all, refreshCounts };
  }, [counts, refreshCounts]);
  return <MenuCountsContext.Provider value={value}>{children}</MenuCountsContext.Provider>;
}

export function useMenuCounts() {
  return useContext(MenuCountsContext);
}
