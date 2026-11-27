import { useCallback, useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import ReasonBox from '../../components/ui/ReasonBox.jsx';
import './ProfilePage.css';
import { useRecentStudents } from '../../state/RecentStudents.jsx';
import { readFoldMode, resetRememberedFolds, saveFoldMode } from '../../state/folds.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_CHIPS, ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import { S3State } from '../../components/s3/FloppyFace.jsx';
import '../../components/s3/s3.css';

const MODES = [
  { key: 'remember', title: 'Remember my choices', text: 'Each section stays open or collapsed the way you last left it.' },
  { key: 'open', title: 'Always expanded', text: 'Every section opens expanded; your clicks last until you leave the page.' },
  { key: 'closed', title: 'Always collapsed', text: 'Only section titles and their one-line summaries show at first.' }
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
                    <span className="sub mut u-d-block">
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
          <dt>Term</dt>
          <dd>{profile.academicTerm || 'No current term'}</dd>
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

function LegacyProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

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
  const roleKey = getRoleKey(user);
  const recents = useRecentStudents();
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [foldMode, setFoldMode] = useState(readFoldMode);
  const isStudent = roleKey === 'normalStudent' || roleKey === 'advisingStudent';

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'MY_PROFILE']}
      help="This is your own profile. Ask the university administrator if something here is wrong."
    >
      <PageHead title="Profile" subtitle="Your account details as the university has them." />

      {profile.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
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
        <Window title="Profile" icon="id">
          <p className="px" role="status">
            Loading
            <span className="cur" />
          </p>
        </Window>
      )}

      {profile.status === 'ready' && (
        <>
          <Window title="Profile" icon="id">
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

      <Window title="Display" icon="list">
        <div className="col prof-disp">
          <span className="prof-disp-t">How sections open on every page, on this browser.</span>
          <div className="prof-modes" role="radiogroup" aria-label="How sections open">
            {MODES.map((mode) => (
              <button
                key={mode.key}
                type="button"
                className={`radio ${foldMode === mode.key ? 'on' : ''}`.trim()}
                role="radio"
                aria-checked={foldMode === mode.key}
                onClick={() => {
                  if (foldMode === mode.key) return;
                  saveFoldMode(mode.key);
                  setFoldMode(mode.key);
                  setToast(`Sections: ${mode.title.toLowerCase()}.`);
                }}
              >
                <span className="dot" aria-hidden="true" />
                <span>
                  <b>{mode.title}</b>
                  {mode.text}
                </span>
              </button>
            ))}
          </div>
          <div className="row wrap prof-acts">
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                resetRememberedFolds();
                setToast('Sections are back to their defaults.');
              }}
            >
              Reset remembered sections
            </button>
            {recents.enabled && (
              <>
                {recents.students.length === 0 && <ReasonBox id="prof-rec-why">The recent students list is empty</ReasonBox>}
                <button
                  type="button"
                  className="btn sm"
                  disabled={recents.students.length === 0}
                  aria-describedby={recents.students.length === 0 ? 'prof-rec-why' : undefined}
                  onClick={() => {
                    recents.clear();
                    setToast('Recent students cleared.');
                  }}
                >
                  Clear recent students
                </button>
              </>
            )}
          </div>
          {recents.enabled && <span className="mut">The menu lists the last 3 students whose record you opened. Only you see this list, on this browser.</span>}
        </div>
      </Window>
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
/* Section 3, boards 28 (administrator) and 24 (student): the new profile look.
   Advisors and coordinators keep the page above unchanged. */
function Fact({ label, children }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function NewProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [why, setWhy] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const [foldMode, setFoldMode] = useState(readFoldMode);
  const recents = useRecentStudents();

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
  const roleKey = getRoleKey(user);
  const isStudent = roleKey === 'normalStudent' || roleKey === 'advisingStudent';
  const isAdvising = data?.role === 'AdvisingStudent';
  const probation = data?.academicStanding === 'Probation';

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'MY_PROFILE']}
      help="This is your own profile. Ask the university administrator if something here is wrong."
    >
      <div className="s3">
        <PageHead
          title="Profile"
          subtitle="Your account details as the university has them. Ask the university administrator if something is wrong."
        />

        {profile.status === 'error' && (
          <S3State
            mood="worried"
            action={
              <button type="button" className="btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            }
          >
            Your profile could not load. {profile.error}
          </S3State>
        )}

        {profile.status === 'loading' && (
          <p className="px" role="status">
            Loading…
          </p>
        )}

        {profile.status === 'ready' && data && (
          <>
            <section className="win">
              <div className="win-t wt">
                <span className="t">Account</span>
              </div>
              <dl className="cd-facts">
                <Fact label="Full name">{data.fullName}</Fact>
                <Fact label="GUC email">{data.gucEmail}</Fact>
                <Fact label="Role">
                  <RoleChip roleKey={getRoleKey(data)} />
                </Fact>
                {isStudent && (
                  <>
                    <Fact label="Student ID">{data.studentId || '—'}</Fact>
                    <Fact label="Major · semester">
                      {data.major || '—'}
                      {data.currentSemester != null ? ` · Semester ${data.currentSemester}` : ''}
                    </Fact>
                    <Fact label="Standing">
                      {data.academicStanding ? <span className={`chip ${probation ? 'red' : 'green'}`}>{data.academicStanding}</span> : '—'}
                    </Fact>
                  </>
                )}
              </dl>
            </section>

            {isStudent && (
              <section className="win">
                <div className="win-t wt">
                  <span className="t">Studies</span>
                </div>
                <dl className="cd-facts">
                  <Fact label="Student type">{data.studentType ? `${data.studentType} student` : '—'}</Fact>
                  <Fact label="Term">{data.academicTerm || 'No current term'}</Fact>
                  <Fact label="Schedule status">
                    {data.workflowStatus ? <span className={statusChipClass(data.workflowStatus)}>{data.workflowStatus}</span> : '—'}
                  </Fact>
                  <Fact label="Waiting on">{!data.blockingStep || data.blockingStep === 'None' ? 'Nothing is waiting' : data.blockingStep}</Fact>
                  <Fact label="Last update">{data.lastUpdate ? formatDateTime(data.lastUpdate) : '—'}</Fact>
                  <Fact label="My advisor">
                    {!isAdvising ? (
                      'Only advising students have an advisor'
                    ) : data.assignedAdvisor ? (
                      <>
                        {data.assignedAdvisor.fullName}
                        <br />
                        <a href={`mailto:${data.assignedAdvisor.gucEmail}`}>{data.assignedAdvisor.gucEmail}</a>
                      </>
                    ) : (
                      'No advisor assigned yet'
                    )}
                  </Fact>
                </dl>
              </section>
            )}
          </>
        )}

        <section className="win">
          <div className="win-t wt">
            <span className="t">Display</span>
          </div>
          <div className="tf-sec">
            <div>
              <h2>Sections</h2>
              <p>How sections open on every page, on this browser.</p>
            </div>
            <div className="col prof-disp">
              <div className="prof-modes" role="radiogroup" aria-label="How sections open">
                {MODES.map((mode) => (
                  <button
                    key={mode.key}
                    type="button"
                    className={`radio ${foldMode === mode.key ? 'on' : ''}`.trim()}
                    role="radio"
                    aria-checked={foldMode === mode.key}
                    onClick={() => {
                      if (foldMode === mode.key) return;
                      saveFoldMode(mode.key);
                      setFoldMode(mode.key);
                      setToast(`Sections: ${mode.title.toLowerCase()}.`);
                    }}
                  >
                    <span className="dot" aria-hidden="true" />
                    <span>
                      <b>{mode.title}</b>
                      {mode.text}
                    </span>
                  </button>
                ))}
              </div>
              <div className="row wrap prof-acts">
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    resetRememberedFolds();
                    setToast('Sections are back to their defaults.');
                  }}
                >
                  Reset remembered sections
                </button>
                {recents.enabled && (
                  <button
                    type="button"
                    className="btn sm"
                    aria-describedby={why ? 'prof-why' : undefined}
                    onClick={() => {
                      if (recents.students.length === 0) {
                        setWhy('The recent students list is already empty.');
                        return;
                      }
                      setWhy('');
                      recents.clear();
                      setToast('Recent students cleared.');
                    }}
                  >
                    Clear recent students
                  </button>
                )}
                {why && (
                  <span className="why" id="prof-why" role="status">
                    <i className="ic ic-warn" aria-hidden="true" />
                    {why}
                  </span>
                )}
              </div>
              {recents.enabled && <span className="help">The menu lists the last 3 students whose record you opened. Only you see this list, on this browser.</span>}
            </div>
          </div>
        </section>

        <Toast message={toast} onClose={closeToast} />
      </div>
    </Shell>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const mine = roleKey === 'administrator' || roleKey === 'normalStudent' || roleKey === 'advisingStudent';
  return mine ? <NewProfile /> : <LegacyProfile />;
}
