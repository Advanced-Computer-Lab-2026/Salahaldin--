import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './state/AuthContext.jsx';
import { getHomePath, getRoleKey } from './config/navigation.js';
import FullPageStatus from './components/FullPageStatus.jsx';
import RequireRole from './components/RequireRole.jsx';
import TemplatesPage from './pages/coordinator/TemplatesPage.jsx';
import NewTemplatePage from './pages/coordinator/NewTemplatePage.jsx';
import TemplateViewPage from './pages/coordinator/TemplateViewPage.jsx';
import AssignStudentsPage from './pages/coordinator/AssignStudentsPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx';
import ProfilePage from './pages/profile/ProfilePage.jsx';
import AlertsPage from './pages/profile/AlertsPage.jsx';
import StudentsDirectoryPage from './pages/students/StudentsDirectoryPage.jsx';
import StudentDetailsPage from './pages/students/StudentDetailsPage.jsx';
import CoordinatorStudentDetails from './pages/students/CoordinatorStudentDetails.jsx';
import AdvisingStudentsPage from './pages/advisor/AdvisingStudentsPage.jsx';
import AdvisingDetailsPage from './pages/advisor/AdvisingDetailsPage.jsx';
import OfferingsPage from './pages/admin/OfferingsPage.jsx';
import NewOfferingPage from './pages/admin/NewOfferingPage.jsx';
import CopyOfferingsPage from './pages/admin/CopyOfferingsPage.jsx';
import OfferingClashesPage from './pages/admin/OfferingClashesPage.jsx';
import OfferingDetailsPage from './pages/admin/OfferingDetailsPage.jsx';
import RoomsPage from './pages/admin/RoomsPage.jsx';
import RoomFormPage from './pages/admin/RoomFormPage.jsx';
import ExamPeriodsPage from './pages/admin/ExamPeriodsPage.jsx';
import ExamPeriodFormPage from './pages/admin/ExamPeriodFormPage.jsx';
import ExamTimetablePage from './pages/exams/ExamTimetablePage.jsx';
import ExamClashesPage from './pages/exams/ExamClashesPage.jsx';
import ExamMovePage from './pages/exams/ExamMovePage.jsx';
import ExamHistoryPage from './pages/exams/ExamHistoryPage.jsx';
import ExamSecondChancePage from './pages/exams/ExamSecondChancePage.jsx';
import MyExamsPage from './pages/exams/MyExamsPage.jsx';
import CoursesPage from './pages/admin/CoursesPage.jsx';
import CourseFormPage from './pages/admin/CourseFormPage.jsx';
import ImportCoursesPage from './pages/admin/ImportCoursesPage.jsx';
import CourseDetailsPage from './pages/admin/CourseDetailsPage.jsx';
import AdvisorsPage from './pages/coordinator/AdvisorsPage.jsx';
import AcademicHistoryPage from './pages/history/AcademicHistoryPage.jsx';
import RemainingCoursesPage from './pages/history/RemainingCoursesPage.jsx';
import ActivityHistoryPage from './pages/history/ActivityHistoryPage.jsx';
import StudentScheduleHistoryPage from './pages/history/StudentScheduleHistoryPage.jsx';
import { RecordRedirect } from './components/RecordTabs.jsx';
import FinancialRecordsPage from './pages/history/FinancialRecordsPage.jsx';
import FinancialRecordPage from './pages/history/FinancialRecordPage.jsx';
import GraduationPlanPage from './pages/advisor/GraduationPlanPage.jsx';
import TranscriptPage from './pages/history/TranscriptPage.jsx';
import WeeklySchedulePage from './pages/schedule/WeeklySchedulePage.jsx';
import RegisteredCoursePage from './pages/schedule/RegisteredCoursePage.jsx';
import SwapGroupsPage from './pages/student/SwapGroupsPage.jsx';
import NewSwapRequestPage from './pages/student/NewSwapRequestPage.jsx';
import MySwapRequestsPage from './pages/student/MySwapRequestsPage.jsx';
import RequestsToAcceptPage from './pages/student/RequestsToAcceptPage.jsx';
import FriendsPage from './pages/friends/FriendsPage.jsx';
import FriendPage from './pages/friends/FriendPage.jsx';
import StudentAppointmentsPage from './pages/appointments/StudentAppointmentsPage.jsx';
import HostAppointmentsPage from './pages/appointments/HostAppointmentsPage.jsx';
import OfficeHoursSetupPage from './pages/appointments/OfficeHoursSetupPage.jsx';
import AcademicTermsPage from './pages/admin/AcademicTermsPage.jsx';
import TermFormPage from './pages/admin/TermFormPage.jsx';
import PreferencesPage from './pages/advising/PreferencesPage.jsx';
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
import ScheduleBuilderListPage from './pages/advisor/ScheduleBuilderListPage.jsx';
import InstructorSchedulePage from './pages/instructor/InstructorSchedulePage.jsx';
import InstructorClassesPage from './pages/instructor/InstructorClassesPage.jsx';
import ClassStudentsPage from './pages/instructor/ClassStudentsPage.jsx';

function CompareRedirect() {
  return <Navigate to=".." relative="path" replace />;
}

function HomeRedirect() {
  const { user, status } = useAuth();
  if (status === 'loading') return <FullPageStatus loading />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getHomePath(getRoleKey(user))} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      <Route
        path="/alerts"
        element={
          <RequireRole>
            <AlertsPage />
          </RequireRole>
        }
      />
      <Route
        path="/profile"
        element={
          <RequireRole>
            <ProfilePage />
          </RequireRole>
        }
      />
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
      <Route
        path="/admin/people/staff"
        element={
          <RequireRole roles={['administrator']}>
            <StaffAccountsPage />
          </RequireRole>
        }
      />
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
      <Route
        path="/admin/terms"
        element={
          <RequireRole roles={['administrator']}>
            <AcademicTermsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/terms/new"
        element={
          <RequireRole roles={['administrator']}>
            <TermFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/terms/:termId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <TermFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/courses"
        element={
          <RequireRole roles={['administrator']}>
            <CoursesPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/courses/:courseId"
        element={
          <RequireRole roles={['administrator']}>
            <CourseDetailsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/courses/new"
        element={
          <RequireRole roles={['administrator']}>
            <CourseFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/courses/import"
        element={
          <RequireRole roles={['administrator']}>
            <ImportCoursesPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/courses/:courseId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <CourseFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/offerings"
        element={
          <RequireRole roles={['administrator']}>
            <OfferingsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/offerings/:offeringId"
        element={
          <RequireRole roles={['administrator']}>
            <OfferingDetailsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/offerings/:offeringId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <NewOfferingPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/offerings/copy"
        element={
          <RequireRole roles={['administrator']}>
            <CopyOfferingsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/offerings/clashes"
        element={
          <RequireRole roles={['administrator']}>
            <OfferingClashesPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/offerings/new"
        element={
          <RequireRole roles={['administrator']}>
            <NewOfferingPage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 2: the exam periods (the Coordinator creates and changes them; the Administrator views) */}
      <Route
        path="/coordinator/exams"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamPeriodsPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/exams/new"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamPeriodFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/exams/:periodId/edit"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamPeriodFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams/periods"
        element={
          <RequireRole roles={['administrator']}>
            <ExamPeriodsPage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 3: a period's timetable (the Coordinator manages it; the Administrator views it) */}
      <Route
        path="/admin/exams/periods/:periodId"
        element={
          <RequireRole roles={['administrator']}>
            <ExamTimetablePage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/exams/:periodId"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamTimetablePage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 4: a period's clash report (Administrator, Coordinator) */}
      <Route
        path="/admin/exams/periods/:periodId/clashes"
        element={
          <RequireRole roles={['administrator']}>
            <ExamClashesPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/exams/:periodId/clashes"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamClashesPage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 5: move an exam (Coordinator) and its history (Administrator, Coordinator) */}
      <Route
        path="/coordinator/exams/:periodId/exams/:examId/move"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamMovePage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/exams/:periodId/exams/:examId/history"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams/periods/:periodId/exams/:examId/history"
        element={
          <RequireRole roles={['administrator']}>
            <ExamHistoryPage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 6: an exam's second-chance midterm list (Administrator, Coordinator) */}
      <Route
        path="/coordinator/exams/:periodId/exams/:examId/second-chance"
        element={
          <RequireRole roles={['coordinator']}>
            <ExamSecondChancePage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams/periods/:periodId/exams/:examId/second-chance"
        element={
          <RequireRole roles={['administrator']}>
            <ExamSecondChancePage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 7: my exams (Normal and Advising Students) */}
      <Route
        path="/student/exams"
        element={
          <RequireRole roles={['normalStudent']}>
            <MyExamsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/exams"
        element={
          <RequireRole roles={['advisingStudent']}>
            <MyExamsPage />
          </RequireRole>
        }
      />
      {/* Exam timetabling, screen 1: the exam rooms (Administrator) */}
      <Route
        path="/admin/exams/rooms"
        element={
          <RequireRole roles={['administrator']}>
            <RoomsPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams/rooms/new"
        element={
          <RequireRole roles={['administrator']}>
            <RoomFormPage />
          </RequireRole>
        }
      />
      <Route
        path="/admin/exams/rooms/:roomId/edit"
        element={
          <RequireRole roles={['administrator']}>
            <RoomFormPage />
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
      <Route path="/coordinator/people/:studentId/advising" element={<RecordRedirect base="/coordinator/people" to="/progress" />} />
      <Route
        path="/coordinator/people/:studentId/progress"
        element={
          <RequireRole roles={['coordinator']}>
            <CoordinatorStudentDetails section="progress" />
          </RequireRole>
        }
      />
      <Route path="/advisor/students/:studentId/builder" element={<RecordRedirect base="/advisor/students" to="/schedule" />} />
      <Route path="/coordinator/people/:studentId/builder" element={<RecordRedirect base="/coordinator/people" to="/schedule" />} />
      <Route path="/admin/people/:studentId/advising" element={<RecordRedirect base="/admin/people" />} />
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
      <Route path="/coordinator/people/:studentId/activity" element={<RecordRedirect base="/coordinator/people" to="/records" hash="#schedule-history" />} />
      <Route
        path="/admin/people/:studentId/history"
        element={
          <RequireRole roles={['administrator']}>
            <StudentScheduleHistoryPage />
          </RequireRole>
        }
      />
      <Route path="/admin/people/:studentId/activity" element={<RecordRedirect base="/admin/people" to="/history" />} />
      <Route
        path="/advisor/students/:studentId/records"
        element={
          <RequireRole roles={['advisor']}>
            <AcademicHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/records/remaining"
        element={
          <RequireRole roles={['advisor']}>
            <RemainingCoursesPage />
          </RequireRole>
        }
      />
      <Route path="/advisor/students/:studentId/history" element={<RecordRedirect base="/advisor/students" to="/records" />} />
      <Route
        path="/advisor/students/:studentId/graduation"
        element={
          <RequireRole roles={['advisor']}>
            <GraduationPlanPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/students/:studentId/graduation/edit"
        element={
          <RequireRole roles={['advisor']}>
            <GraduationPlanPage edit />
          </RequireRole>
        }
      />
      <Route path="/advisor/students/:studentId/graduation-plan" element={<RecordRedirect base="/advisor/students" to="/graduation" />} />
      <Route path="/advisor/students/:studentId/exit-exam" element={<RecordRedirect base="/advisor/students" to="/graduation" hash="#exit-exam" />} />
      <Route
        path="/coordinator/people/:studentId/records"
        element={
          <RequireRole roles={['coordinator']}>
            <AcademicHistoryPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/people/:studentId/records/remaining"
        element={
          <RequireRole roles={['coordinator']}>
            <RemainingCoursesPage />
          </RequireRole>
        }
      />
      <Route path="/coordinator/people/:studentId/history" element={<RecordRedirect base="/coordinator/people" to="/records" />} />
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
      <Route
        path="/coordinator/templates/:templateId"
        element={
          <RequireRole roles={['coordinator']}>
            <TemplateViewPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/templates/:templateId/edit"
        element={
          <RequireRole roles={['coordinator']}>
            <NewTemplatePage />
          </RequireRole>
        }
      />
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
      <Route path="/coordinator/people/:studentId/advisor" element={<RecordRedirect base="/coordinator/people" to="?advisor=1" />} />
      <Route
        path="/student/schedule"
        element={
          <RequireRole roles={['normalStudent']}>
            <WeeklySchedulePage />
          </RequireRole>
        }
      />
      <Route
        path="/student/schedule/courses/:courseId"
        element={
          <RequireRole roles={['normalStudent']}>
            <RegisteredCoursePage />
          </RequireRole>
        }
      />
      <Route
        path="/student/swap"
        element={
          <RequireRole roles={['normalStudent']}>
            <SwapGroupsPage />
          </RequireRole>
        }
      />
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
      <Route
        path="/student/swap/accept"
        element={
          <RequireRole roles={['normalStudent']}>
            <RequestsToAcceptPage />
          </RequireRole>
        }
      />
      <Route
        path="/friends"
        element={
          <RequireRole roles={['normalStudent', 'advisingStudent']}>
            <FriendsPage />
          </RequireRole>
        }
      />
      <Route
        path="/student/appointments"
        element={
          <RequireRole roles={['normalStudent']}>
            <StudentAppointmentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advising/appointments"
        element={
          <RequireRole roles={['advisingStudent']}>
            <StudentAppointmentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/appointments"
        element={
          <RequireRole roles={['advisor']}>
            <HostAppointmentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/office-hours"
        element={
          <RequireRole roles={['advisor']}>
            <OfficeHoursSetupPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/appointments"
        element={
          <RequireRole roles={['coordinator']}>
            <HostAppointmentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/coordinator/office-hours"
        element={
          <RequireRole roles={['coordinator']}>
            <OfficeHoursSetupPage />
          </RequireRole>
        }
      />
      <Route
        path="/friends/:userId"
        element={
          <RequireRole roles={['normalStudent', 'advisingStudent']}>
            <FriendPage />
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
      <Route path="/advising/schedule/slot-changes" element={<Navigate to="/advising/schedule#slot-changes" replace />} />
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
      <Route path="/advising/overview" element={<Navigate to="/advising/schedule" replace />} />
      <Route
        path="/advising/preferences"
        element={
          <RequireRole roles={['advisingStudent']}>
            <PreferencesPage />
          </RequireRole>
        }
      />
      <Route path="/advisor/students/:studentId/preferences" element={<RecordRedirect base="/advisor/students" to="/schedule" hash="#preferences" />} />
      <Route path="/coordinator/people/:studentId/preferences" element={<RecordRedirect base="/coordinator/people" to="/schedule" hash="#preferences" />} />
      <Route path="/advising/courses" element={<Navigate to="/advising/schedule" replace />} />
      <Route
        path="/advising/wallet"
        element={
          <RequireRole roles={['advisingStudent']}>
            <WalletPage />
          </RequireRole>
        }
      />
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
      <Route
        path="/coordinator/inbox"
        element={
          <RequireRole roles={['coordinator']}>
            <RequestsInboxPage />
          </RequireRole>
        }
      />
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
      <Route
        path="/coordinator/pending"
        element={
          <RequireRole roles={['coordinator']}>
            <PendingWorkPage />
          </RequireRole>
        }
      />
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
      <Route
        path="/advising/history/graduation"
        element={
          <RequireRole roles={['advisingStudent']}>
            <GraduationPage />
          </RequireRole>
        }
      />
      <Route
        path="/advisor/schedule-builder"
        element={
          <RequireRole roles={['advisor']}>
            <ScheduleBuilderListPage />
          </RequireRole>
        }
      />
      <Route
        path="/instructor/schedule"
        element={
          <RequireRole roles={['instructor']}>
            <InstructorSchedulePage />
          </RequireRole>
        }
      />
      <Route
        path="/instructor/classes"
        element={
          <RequireRole roles={['instructor']}>
            <InstructorClassesPage />
          </RequireRole>
        }
      />
      <Route
        path="/instructor/classes/:offeringId/:type/:groupNumber"
        element={
          <RequireRole roles={['instructor']}>
            <ClassStudentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/instructor/appointments"
        element={
          <RequireRole roles={['instructor']}>
            <HostAppointmentsPage />
          </RequireRole>
        }
      />
      <Route
        path="/instructor/office-hours"
        element={
          <RequireRole roles={['instructor']}>
            <OfficeHoursSetupPage />
          </RequireRole>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
