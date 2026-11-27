import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Toast from '../../components/ui/Toast.jsx';
import IdCard, { initialsOf } from '../../components/paper/IdCard.jsx';
import './ProfilePage.css';
import { useRecentStudents } from '../../state/RecentStudents.jsx';
import { readFoldMode, resetRememberedFolds, saveFoldMode } from '../../state/folds.js';
import { useCurrentTerm } from '../../state/useCurrentTerm.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../state/AuthContext.jsx';
import { ROLE_LABELS, getRoleKey } from '../../config/navigation.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { cleanMessage } from '../../utils/cleanMessage.js';
import { termName } from '../../utils/academicTerms.js';
import { formatDate } from '../../utils/formatDate.js';

const MODES = [
  { key: 'remember', title: 'Remember my choices', text: 'Each section stays open or collapsed the way you last left it.' },
  { key: 'open', title: 'Always expanded', text: 'Every section opens expanded; your clicks last until you leave the page.' },
  { key: 'closed', title: 'Always collapsed', text: 'Only section titles and their one-line summaries show at first.' }
];

// The date each role watches this term (same as the menu's deadline card).
const TERM_DATE = {
  advisor: { key: 'advisingDeadline', label: 'Advising deadline' },
  coordinator: { key: 'advisingDeadline', label: 'Advising deadline' },
  administrator: { key: 'teachingStart', label: 'Teaching starts' }
};

// An advising student doesn't see the schedule while the advisor is still building it.
const HIDDEN_FROM_STUDENT = ['Not Started', 'Draft', 'Reopened'];
const REVIEW = ['Ready for Student Review', 'Change Request Pending'];

function Row({ label, children, action }) {
  return (
    <div className="prof-row">
      <div className="col prof-rv">
        <span className="k">{label}</span>
        <span>{children}</span>
      </div>
      {action}
    </div>
  );
}

// Display settings, opened from the "Display settings" button.
function DisplaySettings({ roleLabel, onClose, onToast }) {
  const recents = useRecentStudents();
  const [foldMode, setFoldMode] = useState(readFoldMode);
  return (
    <Modal title="Display settings" onClose={onClose} className="prof-mdl">
      <span className="mut">Applies to your pages as {roleLabel}, on this browser.</span>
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
              onToast(`Sections: ${mode.title.toLowerCase()}.`);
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
            onToast('Sections are back to their defaults.');
          }}
        >
          Reset remembered sections
        </button>
        {recents.enabled && (
          <button
            type="button"
            className="btn sm"
            disabled={recents.students.length === 0}
            title={recents.students.length === 0 ? 'The recent students list is empty' : undefined}
            onClick={() => {
              recents.clear();
              onToast('Recent students cleared.');
            }}
          >
            Clear recent students
          </button>
        )}
      </div>
      {recents.enabled && <span className="mut">The menu lists the last 3 students whose record you opened. Only you see this list.</span>}
    </Modal>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const roleKey = getRoleKey(user);
  const [profile, setProfile] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [settings, setSettings] = useState(false);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const term = useCurrentTerm(Boolean(user));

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
  const myRole = data ? getRoleKey(data) : roleKey;
  const roleLabel = ROLE_LABELS[myRole] || data?.role || 'Unknown role';
  const isStudent = myRole === 'normalStudent' || myRole === 'advisingStudent';
  const isAdvising = myRole === 'advisingStudent';

  // Every user: full name, GUC email, role. Students also: ID, type, major, semester and standing.
  const studentType = data?.studentType || (isAdvising ? 'Advising' : 'Normal');
  const standing = data?.academicStanding === 'Probation' ? 'On probation' : `${studentType} student`;
  const rows = !data
    ? []
    : isStudent
      ? [
          ['ID', data.studentId || '—'],
          ['Email', data.gucEmail],
          ['Major', [data.major, data.currentSemester != null ? `Semester ${data.currentSemester}` : null].filter(Boolean).join(' · ') || '—'],
          ['Type', studentType],
          ['Standing', standing]
        ]
      : [
          ['Role', roleLabel],
          ['Email', data.gucEmail]
        ];

  const status = data?.workflowStatus && !(isAdvising && HIDDEN_FROM_STUDENT.includes(data.workflowStatus)) ? data.workflowStatus : '';
  const adv = data?.assignedAdvisor;
  const termDate = TERM_DATE[myRole] && term ? term[TERM_DATE[myRole].key] : null;

  return (
    <Shell
      path={[(ROLE_LABELS[roleKey] || 'USER').toUpperCase().replace(/ /g, '_'), 'MY_PROFILE']}
      help="This is your own profile. Ask the university administrator if something here is wrong."
    >
      <PageHead
        title="Profile"
        subtitle="Your account as the university has it. Ask the administrator if something is wrong."
        actions={
          <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setSettings(true)}>
            Display settings
          </button>
        }
      />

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

      {profile.status === 'ready' && data && (
        <section className="win prof-win" aria-label="Profile">
          <div className="prof-blk">
            <div className="shd">
              <h2>Me</h2>
            </div>
            <IdCard
              wide
              name={data.fullName}
              initials={initialsOf(data.fullName)}
              role={isStudent ? roleLabel : `Staff · ${roleLabel}`}
              label="My card"
              rows={rows}
            />
          </div>

          <div className="prof-blk">
            <div className="shd">
              <h2>{isStudent ? 'My studies' : 'Current term'}</h2>
            </div>
            <div className="prof-panel">
              {isStudent ? (
                <>
                  <Row
                    label={`Schedule${data.academicTerm ? ` · ${data.academicTerm}` : ''}`}
                    action={
                      <Link className="btn sm" to={isAdvising ? '/advising/schedule' : '/student/schedule'}>
                        My schedule →
                      </Link>
                    }
                  >
                    {status ? (
                      <span className={statusChipClass(status)}>{REVIEW.includes(status) ? 'Ready for your review' : status}</span>
                    ) : (
                      <span className="mut">Not ready yet</span>
                    )}
                  </Row>
                  {isAdvising && (
                    <Row label="My advisor">
                      {adv ? (
                        <>
                          {adv.fullName} · <a href={`mailto:${adv.gucEmail}`}>{adv.gucEmail}</a>
                        </>
                      ) : (
                        <span className="mut">Not assigned yet</span>
                      )}
                    </Row>
                  )}
                </>
              ) : (
                <>
                  <Row label="Term">{term ? termName(term) : <span className="mut">No current term</span>}</Row>
                  {termDate && <Row label={TERM_DATE[myRole].label}>{formatDate(termDate)}</Row>}
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {settings && <DisplaySettings roleLabel={roleLabel} onClose={() => setSettings(false)} onToast={setToast} />}
      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}
