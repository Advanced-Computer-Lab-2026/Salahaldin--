import { useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import { api } from '../../services/api.js';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

// req 4: every role sees their own profile. GET /api/users/me only ever returns the caller's own account,
// so this page cannot show anyone else's.
//   Everyone: full name, GUC email, role.
//   Students also: student ID, student type, major, current semester, academic standing,
//   assigned advisor (advising students), and schedule status.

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
              <dt>Advisor</dt>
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
  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  // Always load it fresh: status, semester or advisor may have changed since sign-in.
  useEffect(() => {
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
  }, [reloadKey]);

  const data = profile.data;
  const roleKey = getRoleKey(data);
  const isStudent = roleKey === 'normalStudent' || roleKey === 'advisingStudent';

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'MY_PROFILE']}
      backTo="/"
      tip="This is your own profile. Ask the university administrator if something here is wrong."
      keybar={[
        { label: 'ROLE', value: ROLE_LABELS[roleKey] || '–' },
        ...(isStudent && data?.workflowStatus ? [{ label: 'SCHEDULE', value: data.workflowStatus }] : [])
      ]}
    >
      <PageHead title="My profile" subtitle="Your account details as the university has them." />

      {profile.status === 'error' && (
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

      {profile.status === 'loading' && (
        <Window title="Profile" icon="user">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {profile.status === 'ready' && (
        <>
          <Window title="Profile" icon="user">
            <div className="col" style={{ gap: 16 }}>
              <div className="row wrap" style={{ gap: 12 }}>
                <h2 className="h2">{data.fullName}</h2>
                <RoleChip roleKey={roleKey} />
              </div>
              <dl className="dl">
                <dt>Full name</dt>
                <dd>{data.fullName}</dd>
                <dt>GUC email</dt>
                <dd>{data.gucEmail}</dd>
                <dt>Role</dt>
                <dd>{ROLE_LABELS[roleKey] || data.role}</dd>
              </dl>
            </div>
          </Window>

          {isStudent && <StudentDetails profile={data} />}
        </>
      )}
    </Shell>
  );
}
