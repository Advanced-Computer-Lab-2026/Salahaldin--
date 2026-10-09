import { Link } from 'react-router-dom';
import Shell from '../components/ui/Shell.jsx';
import PageHead from '../components/ui/PageHead.jsx';
import Window from '../components/ui/Window.jsx';
import Floppy from '../components/ui/Floppy.jsx';
import { useAuth } from '../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../config/navigation.js';

const PAGES = {
  '/coordinator/pending': {
    title: 'Pending work',
    home: true,
    what: 'Your pending work will collect the requests and schedules that are waiting for you. Until then, start from Schedule templates or People.',
    links: [
      { label: 'Schedule templates', to: '/coordinator/templates', icon: 'cal' },
      { label: 'People', to: '/coordinator/people', icon: 'user' }
    ]
  },
  '/coordinator/inbox': {
    title: 'Requests inbox',
    what: 'The requests inbox will list the students’ requests that need a coordinator decision.',
    links: [
      { label: 'Schedule templates', to: '/coordinator/templates', icon: 'cal' },
      { label: 'People', to: '/coordinator/people', icon: 'user' }
    ]
  },
  '/coordinator/history': {
    title: 'History & finance',
    what: 'History & finance will show activity history and payments.',
    links: [
      { label: 'Schedule templates', to: '/coordinator/templates', icon: 'cal' },
      { label: 'People', to: '/coordinator/people', icon: 'user' }
    ]
  },
  '/advisor/schedule-builder': {
    title: 'Schedule builder',
    what: 'The schedule builder is where you will build an advising student’s draft schedule.',
    links: [{ label: 'Advising students', to: '/advisor/students', icon: 'user' }]
  },
  '/advisor/plans': {
    title: 'Plans & requests',
    what: 'Plans & requests will list your students’ plans and requests.',
    links: [{ label: 'Advising students', to: '/advisor/students', icon: 'user' }]
  },
  '/admin/history': {
    title: 'History & finance',
    what: 'History & finance will show activity history and payments.',
    links: [
      { label: 'Academic terms', to: '/admin/terms', icon: 'clock' },
      { label: 'Offerings', to: '/admin/offerings', icon: 'cal' },
      { label: 'People', to: '/admin/people', icon: 'user' }
    ]
  }
};

export const COMING_SOON_PATHS = Object.keys(PAGES);

export default function ComingSoonPage({ path }) {
  const { user } = useAuth();
  const page = PAGES[path];
  const roleLabel = ROLE_LABELS[getRoleKey(user)] || 'User';
  const slug = page.title.toUpperCase().replace(/ & /g, '_').replace(/ /g, '_');

  return (
    <Shell
      path={[roleLabel.toUpperCase().replace(/ /g, '_'), slug]}
      showBack={!page.home}
      tip="This part of CAMPUS/OS arrives in a later sprint. The buttons on the page take you to what works today."
      keybar={[
        { label: 'ROLE', value: roleLabel },
        { label: 'STATUS', value: 'Coming in a later sprint' }
      ]}
    >
      <PageHead title={page.title} subtitle="Coming in a later sprint." />
      <Window title={`${slug}.DB`} icon="clock">
        <div className="col" style={{ minHeight: 260, justifyContent: 'center', alignItems: 'center', textAlign: 'center', gap: 14, padding: 16 }}>
          <Floppy size={96} />
          <b className="px" style={{ fontSize: 13 }}>
            Not built yet
          </b>
          <span style={{ maxWidth: 560 }}>{page.what}</span>
          <div className="row wrap" style={{ gap: 12, justifyContent: 'center' }}>
            {page.links.map((link, index) => (
              <Link key={link.to} className={`btn ${index === 0 ? 'pri' : ''}`.trim()} to={link.to}>
                <i className={`ic ic-${link.icon}`} aria-hidden="true" />
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </Window>
    </Shell>
  );
}