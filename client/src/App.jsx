import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './state/AuthContext.jsx';
import { getHomePath, getRoleKey } from './config/navigation.js';
import FullPageStatus from './components/FullPageStatus.jsx';
import RequireRole from './components/RequireRole.jsx';
import TemplatesPage from './pages/coordinator/TemplatesPage.jsx';
import NewTemplatePage from './pages/coordinator/NewTemplatePage.jsx';
import AssignStudentsPage from './pages/coordinator/AssignStudentsPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx';
import ProfilePage from './pages/profile/ProfilePage.jsx';
import AlertsPage from './pages/profile/AlertsPage.jsx';
import StudentsDirectoryPage from './pages/students/StudentsDirectoryPage.jsx';
import StudentDetailsPage from './pages/students/StudentDetailsPage.jsx';
import AdvisingStudentsPage from './pages/advisor/AdvisingStudentsPage.jsx';
import AdvisingDetailsPage from './pages/advisor/AdvisingDetailsPage.jsx';
import OfferingsPage from './pages/admin/OfferingsPage.jsx';
import NewOfferingPage from './pages/admin/NewOfferingPage.jsx';
import CopyOfferingsPage from './pages/admin/CopyOfferingsPage.jsx';
import OfferingDetailsPage from './pages/admin/OfferingDetailsPage.jsx';
import CoursesPage from './pages/admin/CoursesPage.jsx';
import CourseFormPage from './pages/admin/CourseFormPage.jsx';
import ImportCoursesPage from './pages/admin/ImportCoursesPage.jsx';
import CourseDetailsPage from './pages/admin/CourseDetailsPage.jsx';
import AdvisorsPage from './pages/coordinator/AdvisorsPage.jsx';
import AcademicHistoryPage from './pages/history/AcademicHistoryPage.jsx';
import ActivityHistoryPage from './pages/history/ActivityHistoryPage.jsx';
import FinancialRecordsPage from './pages/history/FinancialRecordsPage.jsx';
import FinancialRecordPage from './pages/history/FinancialRecordPage.jsx';
import GraduationPlanPage from './pages/advisor/GraduationPlanPage.jsx';
import ExitExamPage from './pages/advisor/ExitExamPage.jsx';
import TranscriptPage from './pages/history/TranscriptPage.jsx';
import WeeklySchedulePage from './pages/schedule/WeeklySchedulePage.jsx';
import RegisteredCoursePage from './pages/schedule/RegisteredCoursePage.jsx';
import SwapGroupsPage from './pages/student/SwapGroupsPage.jsx';
import NewSwapRequestPage from './pages/student/NewSwapRequestPage.jsx';
import MySwapRequestsPage from './pages/student/MySwapRequestsPage.jsx';
import RequestsToAcceptPage from './pages/student/RequestsToAcceptPage.jsx';
import AssignAdvisorPage from './pages/coordinator/AssignAdvisorPage.jsx';
import OverviewPage from './pages/advising/OverviewPage.jsx';
import AcademicTermsPage from './pages/admin/AcademicTermsPage.jsx';
import TermFormPage from './pages/admin/TermFormPage.jsx';
import PreferencesPage from './pages/advising/PreferencesPage.jsx';
import StudentPreferencesPage from './pages/advisor/StudentPreferencesPage.jsx';
import StaffAccountsPage from './pages/admin/StaffAccountsPage.jsx';
import WalletPage from './pages/advising/WalletPage.jsx';
import PaymentHistoryPage from './pages/advising/PaymentHistoryPage.jsx';
import ExtraHoursListPage from './pages/advising/ExtraHoursListPage.jsx';
import ExtraHoursPaymentPage from './pages/advising/ExtraHoursPaymentPage.jsx';
import RequestsInboxPage from './pages/coordinator/RequestsInboxPage.jsx';
import RemovalRequestPage from './pages/coordinator/RemovalRequestPage.jsx';
import ExtraHoursInboxPage from './pages/coordinator/ExtraHoursInboxPage.jsx';
import SlotChangeInboxPage from './pages/coordinator/SlotChangeInboxPage.jsx';
import AdvisorSlotChangesPage from './pages/advisor/AdvisorSlotChangesPage.jsx';
import SlotChangeRequestPage from './pages/requests/SlotChangeRequestPage.jsx';
import ExtraHoursRequestPage from './pages/coordinator/ExtraHoursRequestPage.jsx';
import ExtraHoursRequestFormPage from './pages/advisor/ExtraHoursRequestFormPage.jsx';
import PlansRequestsPage from './pages/advisor/PlansRequestsPage.jsx';
import ExitExamInboxPage from './pages/coordinator/ExitExamInboxPage.jsx';
import ExitExamRequestPage from './pages/coordinator/ExitExamRequestPage.jsx';
import PlansInboxPage from './pages/coordinator/PlansInboxPage.jsx';
import PendingWorkPage from './pages/coordinator/PendingWorkPage.jsx';
import AdvisorPlansPage from './pages/advisor/AdvisorPlansPage.jsx';
import GraduationPlanReviewPage from './pages/plans/GraduationPlanReviewPage.jsx';
import GraduationPage from './pages/advising/GraduationPage.jsx';
import ComingSoonPage, { COMING_SOON_PATHS } from './pages/ComingSoonPage.jsx';
import ScheduleBuilderPage from './pages/advisor/ScheduleBuilderPage.jsx';
import ScheduleBuilderListPage from './pages/advisor/ScheduleBuilderListPage.jsx';

function CompareRedirect() {
  return <Navigate to=".." relative="path" replace />;
}

function HomeRedirect() {
  const { user, status } = useAuth();
  if (status === 'loading') return <FullPageStatus loading title="Loading" message="Checking your session." />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getHomePath(getRoleKey(user))} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      {/* req 2: reset a forgotten password with a one-time code (no session needed, every role) */}
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* req 5: my in-app notifications, for every role (sidebar "Alerts", top-bar bell) */}
      <Route
        path="/alerts"
        element={
          <RequireRole>
            <AlertsPage />
          </RequireRole>
        }
        />
      {/* req 4: my own profile, for every role (sidebar "Profile", my name in the top bar) */}
      <Route
        path="/profile"
        element={
          <RequireRole>
            <ProfilePage />
          </RequireRole>
        }
      />
      {/* req 6-9: students directory (Coordinator and Administrator "People") */}
      <Route
        path="/coordinator/people"
        element={
          <RequireRole roles={['coordinator']}>
            <StudentsDirectoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/advisors"
        element={
          <RequireRole roles={['coordinator']}>
            <AdvisorsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/people"
        element={
          <RequireRole roles={['administrator']}>
            <StudentsDirectoryPage />
          </RequireRole>
        }
      />
      {/* req 10: activate or deactivate staff accounts (Administrator "People > Staff"). Before /admin/people/:studentId. */}
      <Route
        path="/admin/people/staff"
        element={
          <RequireRole roles={['administrator']}>
            <StaffAccountsPage />
          </RequireRole>
        }
      />
      {/* req 6-9: one student's details page, opened from the students directory */}
      <Route
        path="/coordinator/people/:studentId"
        element={
          <RequireRole roles={['coordinator']}>
            <StudentDetailsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/people/:studentId"
        element={
          <RequireRole roles={['administrator']}>
            <StudentDetailsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students"
        element={
          <RequireRole roles={['advisor']}>
            <AdvisingStudentsPage />
          </RequireRole>
        }
      />
      {/* req 16: academic terms and their dates (Administrator "Academic terms") */}
      <Route
        path="/admin/terms"
        element={
          <RequireRole roles={['administrator']}>
            <AcademicTermsPage />
          </RequireRole>
        }
      />
      {/* req 16: create an academic term */}
      <Route
        path="/admin/terms/new"
        element={
          <RequireRole roles={['administrator']}>
            <TermFormPage />
          </RequireRole>
        }
      />
      {/* req 17: update an academic term and its dates (the same form as req 16, in edit mode) */}
      <Route
        path="/admin/terms/:termId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <TermFormPage />
          </RequireRole>
        }
      />
      {/* req 19: the course catalogue (Administrator "Course catalogue") */}
      <Route
        path="/admin/courses"
        element={
          <RequireRole roles={['administrator']}>
            <CoursesPage />
          </RequireRole>
        }
      />
      {/* req 19, 21: one course's details page, where it can be deleted */}
      <Route
        path="/admin/courses/:courseId"
        element={
          <RequireRole roles={['administrator']}>
            <CourseDetailsPage />
          </RequireRole>
        }
      />
      {/* req 18: create a catalogue course */}
      <Route
        path="/admin/courses/new"
        element={
          <RequireRole roles={['administrator']}>
            <CourseFormPage />
          </RequireRole>
        }
      />
      {/* req 128: import many catalogue courses from a CSV file */}
      <Route
        path="/admin/courses/import"
        element={
          <RequireRole roles={['administrator']}>
            <ImportCoursesPage />
          </RequireRole>
        }
      />
      {/* req 20: update a catalogue course */}
      <Route
        path="/admin/courses/:courseId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <CourseFormPage />
          </RequireRole>
        }
      />
      {/* req 23: course offerings of a term (Administrator "Offerings") */}
      <Route
        path="/admin/offerings"
        element={
          <RequireRole roles={['administrator']}>
            <OfferingsPage />
          </RequireRole>
        }
      />
      {/* req 23: one offering's details page with all its slots */}
      <Route
        path="/admin/offerings/:offeringId"
        element={
          <RequireRole roles={['administrator']}>
            <OfferingDetailsPage />
          </RequireRole>
        }
      />
      {/* req 25: update an offering or its slots (the same form as req 22, in edit mode) */}
      <Route
        path="/admin/offerings/:offeringId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <NewOfferingPage />
          </RequireRole>
        }
      />
      {/* req 24: copy a previous term's offerings into a later term, as unpublished drafts */}
      <Route
        path="/admin/offerings/copy"
        element={
          <RequireRole roles={['administrator']}>
            <CopyOfferingsPage />
          </RequireRole>
        }
      />
      {/* req 22: create a course offering with its slots */}
      <Route
        path="/admin/offerings/new"
        element={
          <RequireRole roles={['administrator']}>
            <NewOfferingPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/history"
        element={
          <RequireRole roles={['advisingStudent']}>
            <AcademicHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId"
        element={
          <RequireRole roles={['advisor']}>
            <AdvisingDetailsPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/advising"
        element={
          <RequireRole roles={['coordinator']}>
            <AdvisingDetailsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/builder"
        element={
          <RequireRole roles={['advisor']}>
            <ScheduleBuilderPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/builder"
        element={
          <RequireRole roles={['coordinator']}>
            <ScheduleBuilderPage />
          </RequireRole>
        }
      />
      {/* req 59: the Administrator opens an advising student's advising summary */}
      <Route
        path="/admin/people/:studentId/advising"
        element={
          <RequireRole roles={['administrator']}>
            <AdvisingDetailsPage />
          </RequireRole>
        }
      />
      {/* req 123: schedule processing and reopening history, for all advising students ("History & finance")
          and for one student from their advising details tabs. */}
      <Route
        path="/coordinator/history"
        element={
          <RequireRole roles={['coordinator']}>
            <ActivityHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/history"
        element={
          <RequireRole roles={['administrator']}>
            <ActivityHistoryPage />
          </RequireRole>
        }
      />
      {/* req 98: the extra-hours financial records, the "Financial records" tab of History & finance */}
      <Route
        path="/coordinator/history/finance"
        element={
          <RequireRole roles={['coordinator']}>
            <FinancialRecordsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/history/finance"
        element={
          <RequireRole roles={['administrator']}>
            <FinancialRecordsPage />
          </RequireRole>
        }
      />
      {/* req 101: one financial record, opened with Details from the list's search or filter results */}
      <Route
        path="/coordinator/history/finance/:recordId"
        element={
          <RequireRole roles={['coordinator']}>
            <FinancialRecordPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/history/finance/:recordId"
        element={
          <RequireRole roles={['administrator']}>
            <FinancialRecordPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/activity"
        element={
          <RequireRole roles={['coordinator']}>
            <ActivityHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/people/:studentId/activity"
        element={
          <RequireRole roles={['administrator']}>
            <ActivityHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/history"
        element={
          <RequireRole roles={['advisor']}>
            <AcademicHistoryPage />
          </RequireRole>
        }
      />
      {/* req 103: the Advisor creates a graduation plan for one of the advising students */}
      <Route
        path="/advisor/students/:studentId/graduation-plan"
        element={
          <RequireRole roles={['advisor']}>
            <GraduationPlanPage />
          </RequireRole>
        }
      />
      {/* req 108: the Advisor requests an exit exam for a student's one remaining failed course */}
      <Route
        path="/advisor/students/:studentId/exit-exam"
        element={
          <RequireRole roles={['advisor']}>
            <ExitExamPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/history"
        element={
          <RequireRole roles={['coordinator']}>
            <AcademicHistoryPage />
          </RequireRole>
        }
      />
      {/* req 28: standard schedule templates for normal students (Coordinator) */}
      <Route
        path="/coordinator/templates"
        element={
          <RequireRole roles={['coordinator']}>
            <TemplatesPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/templates/new"
        element={
          <RequireRole roles={['coordinator']}>
            <NewTemplatePage />
          </RequireRole>
        }
      />
      {/* req 29: update a schedule template (the same form, filled with the saved template) */}
      <Route
        path="/coordinator/templates/:templateId/edit"
        element={
          <RequireRole roles={['coordinator']}>
            <NewTemplatePage />
          </RequireRole>
        }
      />
      {/* req 30: assign or reassign normal students to a study group (its template) */}
      <Route
        path="/coordinator/templates/:templateId/students"
        element={
          <RequireRole roles={['coordinator']}>
            <AssignStudentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/history/transcript"
        element={
          <RequireRole roles={['advisingStudent']}>
            <TranscriptPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/transcript"
        element={
          <RequireRole roles={['advisor']}>
            <TranscriptPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/transcript"
        element={
          <RequireRole roles={['coordinator']}>
            <TranscriptPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/advisor"
        element={
          <RequireRole roles={['coordinator']}>
            <AssignAdvisorPage />
          </RequireRole>
        }
      />
      {/* req 31-33: "My schedule" (weekly schedule, registered courses, course details). Students see their own;
          staff open it from a student's details page. */}
      <Route
        path="/student/schedule"
        element={
          <RequireRole roles={['normalStudent']}>
            <WeeklySchedulePage />
          </RequireRole>
        }
      />
      {/* req 33: one registered course's lecture, tutorial and lab, opened from the schedule page above. */}
      <Route
        path="/student/schedule/courses/:courseId"
        element={
          <RequireRole roles={['normalStudent']}>
            <RegisteredCoursePage />
          </RequireRole>
        }
      />
      {/* req 34: groups a normal student can swap their whole schedule with */}
      <Route
        path="/student/swap"
        element={
          <RequireRole roles={['normalStudent']}>
            <SwapGroupsPage />
          </RequireRole>
        }
      />
      {/* req 38: a normal student's own whole-schedule swap requests and their statuses */}
      <Route
        path="/student/swap/new"
        element={
          <RequireRole roles={['normalStudent']}>
            <NewSwapRequestPage />
          </RequireRole>
        }
      />
      <Route
        path="/student/swap/requests"
        element={
          <RequireRole roles={['normalStudent']}>
            <MySwapRequestsPage />
          </RequireRole>
        }
      />
      {/* req 36-37: other students' open swap requests this student can complete, and completing one */}
      <Route
        path="/student/swap/accept"
        element={
          <RequireRole roles={['normalStudent']}>
            <RequestsToAcceptPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/schedule"
        element={
          <RequireRole roles={['advisingStudent']}>
            <WeeklySchedulePage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/schedule/courses/:courseId"
        element={
          <RequireRole roles={['advisingStudent']}>
            <RegisteredCoursePage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/schedule"
        element={
          <RequireRole roles={['advisor']}>
            <WeeklySchedulePage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/schedule/courses/:courseId"
        element={
          <RequireRole roles={['advisor']}>
            <RegisteredCoursePage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/schedule"
        element={
          <RequireRole roles={['coordinator']}>
            <WeeklySchedulePage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/schedule/courses/:courseId"
        element={
          <RequireRole roles={['coordinator']}>
            <RegisteredCoursePage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/people/:studentId/schedule"
        element={
          <RequireRole roles={['administrator']}>
            <WeeklySchedulePage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/people/:studentId/schedule/courses/:courseId"
        element={
          <RequireRole roles={['administrator']}>
            <RegisteredCoursePage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/overview"
        element={
          <RequireRole roles={['advisingStudent']}>
            <OverviewPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/preferences"
        element={
          <RequireRole roles={['advisingStudent']}>
            <PreferencesPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/preferences"
        element={
          <RequireRole roles={['advisor']}>
            <StudentPreferencesPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/preferences"
        element={
          <RequireRole roles={['coordinator']}>
            <StudentPreferencesPage />
          </RequireRole>
        }
      />
      {/* req 32-33 now live on the My schedule page (/advising/schedule); keep the old address working. */}
      <Route path="/advising/courses" element={<Navigate to="/advising/schedule" replace />} />
      <Route
        path="/advising/wallet"
        element={
          <RequireRole roles={['advisingStudent']}>
            <WalletPage />
          </RequireRole>
        }
      />
      {/* req 97: my extra-hours payment and deferred-charge history ("Wallet & extra hours" > "Payment history") */}
      <Route
        path="/advising/wallet/history"
        element={
          <RequireRole roles={['advisingStudent']}>
            <PaymentHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/extra-hours"
        element={
          <RequireRole roles={['advisingStudent']}>
            <ExtraHoursListPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/extra-hours/:requestId"
        element={
          <RequireRole roles={['advisingStudent']}>
            <ExtraHoursPaymentPage />
          </RequireRole>
        }
      />
      {/* req 65-67: requests inbox, mandatory-course removal requests (sidebar "Requests inbox") */}
      <Route
        path="/coordinator/inbox"
        element={
          <RequireRole roles={['coordinator']}>
            <RequestsInboxPage />
          </RequireRole>
        }
      />
      {/* req 68: one mandatory-course removal request, opened from the Requests inbox */}
      <Route
        path="/coordinator/inbox/removals/:requestId"
        element={
          <RequireRole roles={['coordinator']}>
            <RemovalRequestPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/inbox/extra-hours"
        element={
          <RequireRole roles={['coordinator']}>
            <ExtraHoursInboxPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/inbox/extra-hours/:requestId"
        element={
          <RequireRole roles={['coordinator']}>
            <ExtraHoursRequestPage />
          </RequireRole>
        }
      />
      <Route path="/coordinator/inbox/slot-changes/:id/compare" element={<CompareRedirect />} />
      <Route
        path="/coordinator/inbox/slot-changes/:id"
        element={
          <RequireRole roles={['coordinator']}>
            <SlotChangeRequestPage />
          </RequireRole>
        }
      />
      {/* req 43: every advising student's slot-change requests (Requests inbox, Slot changes tab) */}
      <Route
        path="/coordinator/inbox/slot-changes"
        element={
          <RequireRole roles={['coordinator']}>
            <SlotChangeInboxPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/extra-hours/new"
        element={
          <RequireRole roles={['advisor']}>
            <ExtraHoursRequestFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/plans"
        element={
          <RequireRole roles={['advisor']}>
            <PlansRequestsPage />
          </RequireRole>
        }
      />
      <Route path="/advisor/plans/slot-changes/:id/compare" element={<CompareRedirect />} />
      <Route
        path="/advisor/plans/slot-changes/:id"
        element={
          <RequireRole roles={['advisor']}>
            <SlotChangeRequestPage />
          </RequireRole>
        }
      />
      {/* req 43: slot-change requests from the Advisor's assigned advising students (Plans & requests, Slot changes tab) */}
      <Route
        path="/advisor/plans/slot-changes"
        element={
          <RequireRole roles={['advisor']}>
            <AdvisorSlotChangesPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/plans/extra-hours/:requestId"
        element={
          <RequireRole roles={['advisor']}>
            <ExtraHoursRequestPage />
          </RequireRole>
        }
      />
      {/* req 122: the Coordinator's pending-work dashboard (sidebar "Pending work", the Coordinator's home) */}
      <Route
        path="/coordinator/pending"
        element={
          <RequireRole roles={['coordinator']}>
            <PendingWorkPage />
          </RequireRole>
        }
      />
      {/* req 109: exit-exam requests (Requests inbox, Exit exams tab) and one request, where it is approved or rejected */}
      <Route
        path="/coordinator/inbox/exit-exams"
        element={
          <RequireRole roles={['coordinator']}>
            <ExitExamInboxPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/inbox/exit-exams/:requestId"
        element={
          <RequireRole roles={['coordinator']}>
            <ExitExamRequestPage />
          </RequireRole>
        }
      />
      {/* req 110-112: submitted graduation plans (Requests inbox, Graduation plans tab). req 113: accept or reject one. */}
      <Route
        path="/coordinator/inbox/plans"
        element={
          <RequireRole roles={['coordinator']}>
            <PlansInboxPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/inbox/plans/:planId"
        element={
          <RequireRole roles={['coordinator']}>
            <GraduationPlanReviewPage />
          </RequireRole>
        }
      />
      {/* req 110: the graduation plans I made (Plans & requests, Graduation plans tab) and one of them, read-only */}
      <Route
        path="/advisor/plans/graduation"
        element={
          <RequireRole roles={['advisor']}>
            <AdvisorPlansPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/plans/graduation/:planId"
        element={
          <RequireRole roles={['advisor']}>
            <GraduationPlanReviewPage />
          </RequireRole>
        }
      />
      {/* req 114-115: my accepted graduation plan and my exit-exam requests (under Academic history) */}
      <Route
        path="/advising/history/graduation"
        element={
          <RequireRole roles={['advisingStudent']}>
            <GraduationPage />
          </RequireRole>
        }
      />
      {COMING_SOON_PATHS.map((path) => (
        <Route
          key={path}
          path={path}
          element={
            <RequireRole roles={[path.startsWith('/coordinator') ? 'coordinator' : path.startsWith('/advisor') ? 'advisor' : 'administrator']}>
              <ComingSoonPage path={path} />
            </RequireRole>
          }
        />
      ))}
      <Route
        path="/advisor/schedule-builder"
        element={
          <RequireRole roles={['advisor']}>
            <ScheduleBuilderListPage />
          </RequireRole>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
