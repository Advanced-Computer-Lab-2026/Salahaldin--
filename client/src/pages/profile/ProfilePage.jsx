import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import AlertsPanel from './AlertsPanel.jsx';
import { api } from '../../services/api.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { useUnreadNotifications } from '../../state/useUnreadNotifications.js';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './ProfilePage.css';

// "Alerts & profile" (/profile), for every role, in two tabs. The tab is kept in the URL (?tab=profile).
// Alerts (req 5, the default because the top-bar bell opens this page): my in-app notifications, marked read here.
// Profile (req 4): my own profile. GET /api/users/me only ever returns the caller's own account,
// so this page cannot show anyone else's.
//   Everyone: full name, GUC email, role.
//   Students also: student ID, student type, major, current semester, academic standing,
//   assigned advisor (advising students), and schedule status.

const TABS = [
  { key: 'alerts', label: 'Alerts', icon: 'bell' },
  { key: 'profile', label: 'Profile', icon: 'user' }
];

function RoleChip({ roleKey }) {
  return <span className={`chip ${ROLE_CHIPS[roleKey] || ''}`.trim()}>{ROLE_LABELS[roleKey] || 'Unknown role'}</span>;
}

function StudentDetails({ profile }) {
  const isAdvising = profile.role === 'AdvisingStudent';
  const probation = profile.academicStanding === 'Probation';
  return (
    <div className="g2">
      <Window title="Studies" icon="grad">
        <dl className="dl">
          <dt>Student ID</dt>
          <dd>{profile.studentId || '—'}</dd>
          <dt>Student type</dt>
          <dd>{profile.studentType ? `${profile.studentType} student` : '—'}</dd>
          <dt>Major</dt>
          <dd>{profile.major || '—'}</dd>
          <dt>Semester</dt>
          <dd>{profile.currentSemester != null ? `Semester ${profile.currentSemester}` : '—'}</dd>
          <dt>Standing</dt>
          <dd>
            {profile.academicStanding ? <span className={`chip ${probation ? 'red' : 'green'}`}>{profile.academicStanding}</span> : '—'}
          </dd>
          {isAdvising && (
            <>
              <dt>My advisor</dt>
              <dd>
                {profile.assignedAdvisor ? (
                  <>
                    {profile.assignedAdvisor.fullName}
                    <span className="sub mut" style={{ display: 'block' }}>
                      <a href={`mailto:${profile.assignedAdvisor.gucEmail}`}>{profile.assignedAdvisor.gucEmail}</a>
                    </span>
                  </>
                ) : (
                  <span className="mut">No advisor assigned yet</span>
                )}
              </dd>
            </>
          )}
        </dl>
      </Window>

      <Window title="Schedule" icon="cal">
        <dl className="dl">
          <dt>Status</dt>
          <dd>{profile.workflowStatus ? <span className={statusChipClass(profile.workflowStatus)}>{profile.workflowStatus}</span> : '—'}</dd>
          <dt>Waiting on</dt>
          <dd>{!profile.blockingStep || profile.blockingStep === 'None' ? <span className="mut">Nothing is waiting</span> : profile.blockingStep}</dd>
          <dt>Last update</dt>
          <dd>{profile.lastUpdate ? formatDateTime(profile.lastUpdate) : '—'}</dd>
        </dl>
      </Window>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'profile' ? 'profile' : 'alerts';
  const unread = useUnreadNotifications(Boolean(user));
  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  // Always load it fresh: status, semester or advisor may have changed since sign-in.
  useEffect(() => {
    if (tab !== 'profile') return undefined;
    const controller = new AbortController();
    setProfile((prev) => ({ ...prev, status: 'loading', error: '' }));
    api
      .get('/users/me', { signal: controller.signal })
      .then((data) => setProfile({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setProfile({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [tab, reloadKey]);

  const data = profile.data;
  const roleKey = getRoleKey(user);
  const isStudent = roleKey === 'normalStudent' || roleKey === 'advisingStudent';
  const openTab = (key) => setSearchParams(key === 'alerts' ? {} : { tab: key });

  return (
    // No backTo: Back goes one step back in history (some roles' home pages are not built yet).
    <Shell
      unread={unread}
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), tab === 'alerts' ? 'ALERTS' : 'MY_PROFILE']}
      tip={
        tab === 'alerts'
          ? 'Mark a notification read once you have seen it. The bell at the top shows how many are left.'
          : 'This is your own profile. Ask the university administrator if something here is wrong.'
      }
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] || '–' },
        { label: 'UNREAD', value: `${unread}` },
        ...(tab === 'profile' && isStudent && data?.workflowStatus ? [{ label: 'SCHEDULE', value: data.workflowStatus }] : [])
      ]}
    >
      <PageHead
        title="Alerts & profile"
        subtitle={tab === 'alerts' ? 'Your notifications, newest first.' : 'Your account details as the university has them.'}
      />

      <div className="tabs profile-tabs" role="tablist" aria-label="Alerts and profile">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`profile-tab-${t.key}`}
            aria-controls="profile-panel"
            className={`tab ${tab === t.key ? 'on' : ''}`.trim()}
            aria-selected={tab === t.key}
            onClick={() => openTab(t.key)}
          >
            <i className={`ic ic-${t.icon}`} aria-hidden="true" />
            {t.label}
            {t.key === 'alerts' && unread > 0 && <span className="n">{unread}</span>}
          </button>
        ))}
      </div>
      <div className="col" style={{ gap: 20 }} role="tabpanel" id="profile-panel" aria-labelledby={`profile-tab-${tab}`}>
      {tab === 'alerts' && <AlertsPanel />}

      {tab === 'profile' && profile.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load your profile</b>
            <span>{profile.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'profile' && profile.status === 'loading' && (
        <Window title="Profile" icon="user">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {tab === 'profile' && profile.status === 'ready' && (
        <>
          <Window title="Profile" icon="user">
            <dl className="dl">
              <dt>Full name</dt>
              <dd>{data.fullName}</dd>
              <dt>GUC email</dt>
              <dd>{data.gucEmail}</dd>
              <dt>Role</dt>
              <dd>
                <RoleChip roleKey={getRoleKey(data)} />
              </dd>
            </dl>
          </Window>

          {isStudent && <StudentDetails profile={data} />}
        </>
      )}
      </div>  
    </Shell>
  );
}
