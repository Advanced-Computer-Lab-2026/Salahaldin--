import { Link, useLocation, useNavigate } from 'react-router-dom';
import Shell from './ui/Shell.jsx';
import Floppy from './ui/Floppy.jsx';
import { useAuth } from '../state/AuthContext.jsx';
import { MENUS, getHomePath, getRoleKey } from '../config/navigation.js';
import './LostPage.css';

export default function LostPage({ denied = false, title, message }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const roleKey = getRoleKey(user);
  const home = user ? getHomePath(roleKey) : '/login';
  const homeLabel = user ? MENUS[roleKey]?.[0]?.items?.[0]?.label || 'My home' : 'Sign in';
  const body = (
    <section className="win lost-w" aria-labelledby="lost-title">
      <div className="lost">
        <div className="lost-dos" aria-hidden="true">
          <div className="lost-t">C:\&gt; open {location.pathname}</div>
          <div className="lost-l">{denied ? 'Access denied' : 'File not found'}</div>
          <div className="lost-l">Abort, Retry, Go home?</div>
        </div>
        <div className="lost-b">
          <Floppy size={72} />
          <div className="col u-gap-12">
            <h1 className="h1" id="lost-title">
              {title || 'Page not found'}
            </h1>
            <span className="lost-m">{message || `There is no page at ${location.pathname}. The link may have a typo, or the page moved.`}</span>
            <div className="row wrap u-gap-10">
              <button type="button" className="btn" onClick={() => navigate(-1)}>
                Back
              </button>
              <Link className="btn pri" to={home}>
                {homeLabel} →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
  if (!user) return <main className="lost-solo">{body}</main>;
  return (
    <Shell path={['PAGE_NOT_FOUND']} showBack={false}>
      {body}
    </Shell>
  );
}
