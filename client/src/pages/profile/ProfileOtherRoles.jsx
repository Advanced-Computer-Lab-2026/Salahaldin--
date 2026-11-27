/* Main's profile page, kept for advisors and coordinators. Administrators and students use the section 3 profile in ProfilePage.jsx. */
import { useCallback, useEffect, useState } from 'react';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import { Link } from 'react-router-dom';
import IdCard from '../../components/paper/IdCard.jsx';
import Rolodex from '../../components/paper/Rolodex.jsx';
import { cleanMessage } from '../../utils/cleanMessage.js';
import Toast from '../../components/ui/Toast.jsx';
import './ProfilePage.css';
import { useRecentStudents } from '../../state/RecentStudents.jsx';
import { readFoldMode, resetRememberedFolds, saveFoldMode } from '../../state/folds.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';

const MODES = [
  { key: 'remember', title: 'Remember my choices', text: 'Each section stays open or collapsed the way you last left it.' },
  { key: 'open', title: 'Always expanded', text: 'Every section opens expanded; your clicks last until you leave the page.' },
  { key: 'closed', title: 'Always collapsed', text: 'Only section titles and their one-line summaries show at first.' }
];

const initialsOf = (name) =>
  String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

const REVIEW = ['Ready for Student Review', 'Change Request Pending'];
const HIDDEN = ['Not Started', 'Draft', 'Reopened'];

function StudentBlocks({ profile }) {
  const isAdvising = profile.role === 'AdvisingStudent';
  const adv = profile.assignedAdvisor;
  const status = profile.workflowStatus && !(isAdvising && HIDDEN.includes(profile.workflowStatus)) ? profile.workflowStatus : '';
  const waiting = !profile.blockingStep || profile.blockingStep === 'None' ? '' : profile.blockingStep.replace(/^Student must /, 'Waiting on you: ');
  return {
    side: isAdvising ? (
      <div className="prof-blk">
        <div className="shd">
          <h2>My advisor</h2>
        </div>
        <Rolodex
          label="My advisor"
          cards={
            adv
              ? [
                  {
                    tab: (adv.fullName || '?')[0],
                    title: adv.fullName,
                    lines: [
                      <a key="m" href={`mailto:${adv.gucEmail}`}>
                        {adv.gucEmail}
                      </a>
                    ],
                    when: 'Your advisor now'
                  }
                ]
              : []
          }
          empty="The coordinator has not assigned your advisor yet."
        />
      </div>
    ) : null,
    schedule: (
      <div className="prof-blk">
        <div className="shd">
          <h2>Schedule{profile.academicTerm ? ` · ${profile.academicTerm}` : ''}</h2>
          <Link className="btn sm" to={isAdvising ? '/advising/schedule' : '/student/schedule'}>
            My schedule →
          </Link>
        </div>
        <div className="row wrap prof-schl">
          {status ? (
            <span className={statusChipClass(status)}>{REVIEW.includes(status) ? 'Ready for your review' : status}</span>
          ) : (
            <span className="mut">Not ready yet</span>
          )}
          {waiting && <span>{waiting}</span>}
          {profile.lastUpdate && <span className="mut">Last update {formatDateTime(profile.lastUpdate)}</span>}
        </div>
      </div>
    )
  };
}

export default function ProfileOtherRoles() {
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
  const blocks = profile.status === 'ready' && isStudent ? StudentBlocks({ profile: data }) : null;

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'MY_PROFILE']}
      help="This is your own profile. Ask the university administrator if something here is wrong."
    >
      <PageHead title="Profile" subtitle="Your account as the university has it. Ask the administrator if something is wrong." />

      {profile.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col u-gap-8">
            <b className="px">Could not load your profile</b>
            <span>{cleanMessage(profile.error)}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {profile.status === 'loading' && (
        <p className="px" role="status">
          Loading
          <span className="cur" />
        </p>
      )}

      <section className="win prof-win" aria-label="Profile">
        {profile.status === 'ready' && (
          <>
            <div className={blocks?.side ? 'prof-pro' : 'prof-pro one'}>
              <div className="prof-blk">
                <div className="shd">
                  <h2>Me</h2>
                </div>
                <IdCard
                  wide
                  name={data.fullName}
                  initials={initialsOf(data.fullName)}
                  role={isStudent ? ROLE_LABELS[getRoleKey(data)] : `Staff · ${ROLE_LABELS[getRoleKey(data)] || data.role}`}
                  label="My card"
                  rows={[
                    isStudent ? ['ID', data.studentId || '—'] : ['Role', ROLE_LABELS[getRoleKey(data)] || data.role],
                    isStudent
                      ? ['Major', [data.major, data.currentSemester != null ? `Semester ${data.currentSemester}` : null].filter(Boolean).join(' · ') || '—']
                      : null,
                    isStudent && data.studentType ? ['Type', `${data.studentType} student`] : null,
                    isStudent ? ['Standing', data.academicStanding || '—'] : null,
                    ['Email', data.gucEmail]
                  ].filter(Boolean)}
                />
              </div>
              {blocks?.side}
            </div>
            {blocks?.schedule}
          </>
        )}

        <div className="prof-blk">
          <div className="shd">
            <h2>Display</h2>
            <span className="mut">Applies on every page, on this browser</span>
          </div>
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
                {recents.students.length === 0 && (
                  <span className="why" id="prof-rec-why">
                    The recent students list is empty
                  </span>
                )}
              </>
            )}
          </div>
          {recents.enabled && <span className="mut">The menu lists the last 3 students whose record you opened. Only you see this list, on this browser.</span>}
        </div>
      </section>
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
