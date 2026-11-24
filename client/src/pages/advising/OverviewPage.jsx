import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Shell from '../../components/ui/Shell.jsx';
import PageHead from '../../components/ui/PageHead.jsx';
import Window from '../../components/ui/Window.jsx';
import Toast from '../../components/ui/Toast.jsx';
import Floppy from '../../components/ui/Floppy.jsx';
import { overviewApi } from '../../services/overviewApi.js';
import { statusChipClass } from '../../utils/statusChips.js';
import { formatDateTime } from '../../utils/formatDate.js';
import './OverviewPage.css';

function splitEmail(email = '') {
  const at = email.indexOf('@');
  return at < 0 ? [email, ''] : [email.slice(0, at), email.slice(at)];
}

function nextStep(step) {
  if (!step || step === 'None') return 'Nothing is waiting. Your schedule is final.';
  return step.replace(/^Student must /, 'You must ');
}

export default function OverviewPage() {
  const [view, setView] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState('');
  const [copyError, setCopyError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setView({ status: 'loading', data: null, error: '' });
    overviewApi
      .get({ signal: controller.signal })
      .then((data) => setView({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err.name !== 'AbortError') setView({ status: 'error', data: null, error: err.message });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const closeToast = useCallback(() => setToast(''), []);

  const me = view.data;
  const isReady = view.status === 'ready';
  const advisor = me?.assignedAdvisor || null;
  const [emailUser, emailDomain] = splitEmail(advisor?.gucEmail);
  const canCopy = typeof navigator !== 'undefined' && Boolean(navigator.clipboard);

  const copyEmail = async () => {
    setCopyError('');
    try {
      await navigator.clipboard.writeText(advisor.gucEmail);
      setToast(`Email copied: ${advisor.gucEmail}`);
    } catch {
      setCopyError('Could not copy the email. Select it above and copy it yourself.');
    }
  };

  return (
    <Shell
      path={['ADVISING_STUDENT', 'OVERVIEW']}
      showBack={false}
      tip="Your advisor's name and GUC email are always here on your overview."
      keybar={[
        { label: 'ROLE', value: 'Advising Student' },
        { label: 'ADVISOR', value: isReady ? advisor?.fullName || 'None yet' : '–' },
        { label: 'STATUS', value: isReady ? me.workflowStatus || '–' : '–' }
      ]}
    >
      <PageHead title="Overview" subtitle="Your advisor and where your schedule stands this term." />

      {view.status === 'error' && (
        <div className="alert" role="alert">
          <i className="ic ic-warn lg" aria-hidden="true" />
          <div className="col" style={{ gap: 8 }}>
            <b className="px">Could not load your overview</b>
            <span>{view.error}</span>
            <div>
              <button type="button" className="btn sm" onClick={() => setReloadKey((key) => key + 1)}>
                <i className="ic ic-clock" aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {view.status === 'loading' && (
        <Window title="MY_ADVISOR.DB" icon="user">
          <div className="col overview-state" role="status">
            <p className="px" style={{ margin: 0, fontSize: 13 }}>
              Loading your overview
              <span className="cur" style={{ marginLeft: 8 }} />
            </p>
          </div>
        </Window>
      )}

      {isReady && (
        <div className="overview-layout">
          <Window
            title="MY_ADVISOR.DB"
            icon="user"
            bodyClassName={advisor ? 'win-b col overview-advisor' : 'win-b col overview-state'}
            footer={advisor && <span className="mut">Your advisor is assigned by the coordinator.</span>}
          >
            {advisor ? (
              <>
                <div className="overview-card">
                  <span className="overview-badge" aria-hidden="true">
                    <i className="ic ic-user" />
                  </span>
                  <dl className="col overview-facts">
                    <dt className="lbl mut">My advisor</dt>
                    <dd className="overview-name">{advisor.fullName}</dd>
                    <dt className="lbl mut overview-gap">GUC email</dt>
                    <dd className="overview-email">
                      <a href={`mailto:${advisor.gucEmail}`}>
                        {emailUser}
                        <wbr />
                        {emailDomain}
                      </a>
                    </dd>
                  </dl>
                </div>
                <div className="row wrap overview-actions">
                  <a className="btn pri" href={`mailto:${advisor.gucEmail}`}>
                    <i className="ic ic-inbox" aria-hidden="true" />
                    Email my advisor
                  </a>
                  {canCopy && (
                    <button type="button" className="btn" onClick={copyEmail}>
                      <i className="ic ic-file" aria-hidden="true" />
                      Copy email
                    </button>
                  )}
                </div>
                {copyError && (
                  <span className="msg-err" role="alert">
                    <i className="ic ic-warn" aria-hidden="true" />
                    {copyError}
                  </span>
                )}
              </>
            ) : (
              <>
                <Floppy size={96} />
                <b className="px" style={{ fontSize: 13 }}>
                  No advisor yet
                </b>
                <span style={{ maxWidth: 460 }}>
                  The coordinator has not assigned your advisor yet. Their name and GUC email will show here once they do.
                </span>
              </>
            )}
          </Window>

          <Window title="MY_SCHEDULE_STATUS.DB" icon="cal" bodyClassName="win-b overview-status">
            <dl className="dl">
              <dt>Term</dt>
              <dd>{me.academicTerm || 'No current term'}</dd>
              <dt>Status</dt>
              <dd>{me.workflowStatus ? <span className={statusChipClass(me.workflowStatus)}>{me.workflowStatus}</span> : '—'}</dd>
              <dt>Next step</dt>
              <dd>{nextStep(me.blockingStep)}</dd>
              <dt>Last update</dt>
              <dd>{me.lastUpdate ? formatDateTime(me.lastUpdate) : 'No activity yet'}</dd>
            </dl>
            {/* req 31-33: the weekly schedule, registered courses and course details (the sidebar has no schedule item). */}
            <div className="row wrap" style={{ marginTop: 16 }}>
              <Link className="btn" to="/advising/schedule">
                <i className="ic ic-cal" aria-hidden="true" />
                My schedule
              </Link>
              {/* req 114-115: my accepted graduation plan and my exit-exam requests */}
              <Link className="btn" to="/advising/history/graduation">
                <i className="ic ic-grad" aria-hidden="true" />
                Graduation plan
              </Link>
            </div>
          </Window>
        </div>
      )}

      <Toast message={toast} onClose={closeToast} />
    </Shell>
  );
}