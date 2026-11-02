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
import OfferingDetailsPage from './pages/admin/OfferingDetailsPage.jsx';
import CoursesPage from './pages/admin/CoursesPage.jsx';
import CourseFormPage from './pages/admin/CourseFormPage.jsx';
import ImportCoursesPage from './pages/admin/ImportCoursesPage.jsx';
import CourseDetailsPage from './pages/admin/CourseDetailsPage.jsx';
import AdvisorsPage from './pages/coordinator/AdvisorsPage.jsx';
import AcademicHistoryPage from './pages/history/AcademicHistoryPage.jsx';
import TranscriptPage from './pages/history/TranscriptPage.jsx';
import WeeklySchedulePage from './pages/schedule/WeeklySchedulePage.jsx';
import RegisteredCoursePage from './pages/schedule/RegisteredCoursePage.jsx';
import SwapGroupsPage from './pages/student/SwapGroupsPage.jsx';
import AssignAdvisorPage from './pages/coordinator/AssignAdvisorPage.jsx';
import OverviewPage from './pages/advising/OverviewPage.jsx';
import AcademicTermsPage from './pages/admin/AcademicTermsPage.jsx';
import TermFormPage from './pages/admin/TermFormPage.jsx';
import PreferencesPage from './pages/advising/PreferencesPage.jsx';
import StudentPreferencesPage from './pages/advisor/StudentPreferencesPage.jsx';
import StaffAccountsPage from './pages/admin/StaffAccountsPage.jsx';
import WalletPage from './pages/advising/WalletPage.jsx';
import RequestsInboxPage from './pages/coordinator/RequestsInboxPage.jsx';
import RemovalRequestPage from './pages/coordinator/RemovalRequestPage.jsx';
import PendingWorkPage from './pages/coordinator/PendingWorkPage.jsx';
import ExitExamRequestPage from './pages/plans/ExitExamRequestPage.jsx';
import GraduationPlanPage from './pages/plans/GraduationPlanPage.jsx';
import PlansRequestsPage from './pages/advisor/PlansRequestsPage.jsx';
import NewExitExamPage from './pages/advisor/NewExitExamPage.jsx';
import GraduationPage from './pages/advising/GraduationPage.jsx';
import ComingSoonPage, { COMING_SOON_PATHS } from './pages/ComingSoonPage.jsx';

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
        path="/advisor/students/:studentId/history"
        element={
          <RequireRole roles={['advisor']}>
            <AcademicHistoryPage />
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
      {/* req 122: the coordinator's pending-work dashboard (sidebar "Pending work", the coordinator's home) */}
      <Route
        path="/coordinator/pending"
        element={
          <RequireRole roles={['coordinator']}>
            <PendingWorkPage />
          </RequireRole>
        }
      />
      {/* req 65-67, 109-112: requests inbox with removal, exit-exam and graduation-plan tabs (sidebar "Requests inbox") */}
      <Route
        path="/coordinator/inbox"
        element={
          <RequireRole roles={['coordinator']}>
            <RequestsInboxPage />
          </RequireRole>
        }
      />
      {/* req 68-69: one mandatory-course removal request and its decision */}
      <Route
        path="/coordinator/inbox/removals/:requestId"
        element={
          <RequireRole roles={['coordinator']}>
            <RemovalRequestPage />
          </RequireRole>
        }
      />
      {/* req 109: one exit-exam request and its decision */}
      <Route
        path="/coordinator/inbox/exit-exams/:requestId"
        element={
          <RequireRole roles={['coordinator']}>
            <ExitExamRequestPage />
          </RequireRole>
        }
      />
      {/* req 113: one submitted graduation plan and its decision */}
      <Route
        path="/coordinator/inbox/plans/:planId"
        element={
          <RequireRole roles={['coordinator']}>
            <GraduationPlanPage />
          </RequireRole>
        }
      />
      {/* req 108, 110: the advisor's graduation plans and exit-exam requests (sidebar "Plans & requests") */}
      <Route
        path="/advisor/plans"
        element={
          <RequireRole roles={['advisor']}>
            <PlansRequestsPage />
          </RequireRole>
        }
      />
      {/* req 108: request an exit exam. Before /advisor/plans/:planId and /advisor/plans/exit-exams/:requestId. */}
      <Route
        path="/advisor/plans/exit-exams/new"
        element={
          <RequireRole roles={['advisor']}>
            <NewExitExamPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/plans/exit-exams/:requestId"
        element={
          <RequireRole roles={['advisor']}>
            <ExitExamRequestPage />
          </RequireRole>
        }
      />
      {/* req 110: one of the advisor's own graduation plans, read-only */}
      <Route
        path="/advisor/plans/:planId"
        element={
          <RequireRole roles={['advisor']}>
            <GraduationPlanPage />
          </RequireRole>
        }
      />
      {/* req 114-115: my accepted graduation plan and my exit-exam requests (under "Academic history") */}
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
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
