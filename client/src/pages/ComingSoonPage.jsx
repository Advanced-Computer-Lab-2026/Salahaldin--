import { Link } from 'react-router-dom';
import Shell from '../components/ui/Shell.jsx';
import PageHead from '../components/ui/PageHead.jsx';
import Window from '../components/ui/Window.jsx';
import Floppy from '../components/ui/Floppy.jsx';
import { useAuth } from '../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../config/navigation.js';

const PAGES = {};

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
      help="This part of CAMPUS/OS arrives in a later sprint. The buttons on the page take you to what works today."
    >
      <PageHead title={page.title} subtitle="Coming in a later sprint." />
      <Window title={`${slug}.DB`} icon="clock">
        <div className="col u-minh-260 u-jc-center u-ai-center u-ta-center u-gap-14 u-p-16">
          <Floppy size={96} />
          <b className="px u-fs-13">
            Not built yet
          </b>
          <span className="u-maxw-560">{page.what}</span>
          <div className="row wrap u-gap-12 u-jc-center">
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
