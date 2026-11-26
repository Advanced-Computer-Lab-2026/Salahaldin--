import { useEffect, useState } from 'react';
import { formatTime } from '../utils/formatDate.js';
import './FullPageStatus.css';

const RETRY_MS = 10000;

export default function FullPageStatus({ loading = false, title, message, onRetry }) {
  const [lastTry, setLastTry] = useState(() => new Date());

  useEffect(() => {
    if (loading || !onRetry) return undefined;
    const timer = setInterval(() => {
      setLastTry(new Date());
      onRetry();
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [loading, onRetry]);

  return (
    <main className="boot">
      <div className="boot-c" role={loading ? 'status' : 'alert'}>
        <div className="boot-logo">
          <span className="boot-sq" aria-hidden="true" />
          CAMPUS/OS
        </div>
        {loading ? (
          <>
            <div className="boot-l">{title || 'Checking your session'}</div>
            <div className="boot-bar" aria-hidden="true">
              <i />
            </div>
          </>
        ) : (
          <>
            <div className="why boot-why">
              <span>
                <b>{title || 'Can’t reach the server'}</b>
                {message || 'Your data is safe. Check your connection; this screen tries again by itself every 10 seconds.'}
              </span>
            </div>
            {onRetry && (
              <div className="row">
                <button
                  type="button"
                  className="btn pri"
                  onClick={() => {
                    setLastTry(new Date());
                    onRetry();
                  }}
                >
                  Try again
                </button>
              </div>
            )}
            <span className="mut">Last try {formatTime(lastTry)}</span>
          </>
        )}
      </div>
    </main>
  );
}
