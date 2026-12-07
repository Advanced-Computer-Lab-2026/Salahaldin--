import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import TeachingWeek from '../../components/instructor/TeachingWeek.jsx';
import { Loading, LoadFailed, NotReady } from '../../components/instructor/States.jsx';
import { useLoad } from '../../components/instructor/useLoad.js';
import { loadCurrentTerm, useCurrentTerm } from '../../state/useCurrentTerm.js';
import { instructorApi, myOfficeHours } from '../../services/instructor.js';
import { termName } from '../../utils/academicTerms.js';
import { plural } from '../../utils/instructor.js';
import { usePhone } from './useInstructorPhone.js';
import './Instructor.css';

export default function InstructorSchedulePage() {
  const term = useCurrentTerm();
  const phone = usePhone();
  const teaching = useLoad((signal) => loadCurrentTerm().then((t) => instructorApi.schedule(t?._id, { signal })), []);
  const office = useLoad((signal) => myOfficeHours({ signal }), []);

  const slots = teaching.data || [];
  const hours = office.status === 'ready' ? office.data : [];
  const lectures = slots.filter((s) => s.type === 'Lecture').length;
  const tutorials = slots.filter((s) => s.type === 'Tutorial').length;
  const labs = slots.filter((s) => s.type === 'Lab').length;
  const termText = term ? termName(term) : 'This term';
  const subtitle =
    teaching.status === 'ready'
      ? [
          termText,
          lectures > 0 && plural(lectures, 'lecture', 'lectures'),
          tutorials > 0 && plural(tutorials, 'tutorial', 'tutorials'),
          labs > 0 && plural(labs, 'lab', 'labs'),
          hours.length > 0 && plural(hours.length, 'office-hours window', 'office-hours windows')
        ]
          .filter(Boolean)
          .join(' · ')
      : termText;

  return (
    <Shell path={['INSTRUCTOR', 'MY_SCHEDULE']} help="Your lectures, tutorials, labs and office hours this term. Open a tutorial or lab to see its students.">
      <PageHead
        title="My schedule"
        subtitle={subtitle}
        actions={
          <Link className="btn" to="/instructor/appointments">
            Appointments →
          </Link>
        }
      />

      <Window title={`Weekly schedule · ${termText}`} icon="cal" bodyClassName="win-b col ins-wb">
        {teaching.status === 'loading' && <Loading what="your schedule" />}
        {teaching.status === 'notready' && <NotReady what="Your teaching schedule" />}
        {teaching.status === 'error' && <LoadFailed what="your schedule" error={teaching.error} onRetry={teaching.reload} />}
        {teaching.status === 'ready' && (
          <>
            {office.status === 'ready' && hours.length === 0 && (
              <p className="help u-m-0">
                You haven&apos;t set office hours yet, so students can&apos;t book you. <Link to="/instructor/office-hours">Set your office hours</Link>
              </p>
            )}
            {office.status === 'error' && (
              <p className="help u-m-0">
                Your office hours could not load, so they are missing from the grid.{' '}
                <button type="button" className="btn sm" onClick={office.reload}>
                  Try again
                </button>
              </p>
            )}
            {slots.length === 0 && hours.length === 0 ? (
              <EmptyState title="Nothing on your week yet">
                No lecture, tutorial or lab is assigned to you this term, and you have no office hours set.
              </EmptyState>
            ) : (
              <TeachingWeek label={`My weekly schedule, ${termText}`} slots={slots} hours={hours} compact={phone} />
            )}
          </>
        )}
      </Window>
    </Shell>
  );
}
