import { useEffect, useRef, useState } from 'react';
import FloppyFace from './FloppyFace.jsx';
import './s3.css';

const TIPS = [
  'Check your schedule early so there is time to ask for a change',
  'Slot changes and swaps close at the deadline shown on your home page',
  "Your advisor's name and email are on your Profile",
  'Forgot your password? Get a code on your GUC email',
  'Good luck this term!'
];

/* Board 25: the signed-out frame shared by sign in and password reset.
   phrases: what Floppy says; a click on Floppy shows the next one.
   log: BOOT.LOG lines, written one by one. */
export default function AuthFrame({ phrases, log, mood = 'happy', children }) {
  const [phraseAt, setPhraseAt] = useState(0);
  const [pop, setPop] = useState(0);
  const [shown, setShown] = useState(0);
  const [open, setOpen] = useState(false);
  const bodyRef = useRef(null);
  const logKey = log.join('\n');
  const phraseKey = phrases.join('\n');

  useEffect(() => {
    setPhraseAt(0);
  }, [phraseKey]);

  useEffect(() => {
    setShown(0);
    const timers = log.map((_, i) => setTimeout(() => setShown(i + 1), i * 700));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logKey]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [shown, open]);

  const speak = () => {
    setPhraseAt((n) => (n + 1) % phrases.length);
    setPop((n) => n + 1);
  };

  return (
    <div className="app solo s3">
      <header className="menubar">
        <div className="logo">
          <span className="lg" />
          CAMPUS/OS
        </div>
        <div className="term">GUC · WINTER 2026</div>
        <div className="auth-ticker" aria-label="Tips">
          <div className="track">
            {TIPS.map((t) => (
              <span key={t}>{t}</span>
            ))}
            {TIPS.map((t) => (
              <span key={`again-${t}`} aria-hidden="true">
                {t}
              </span>
            ))}
          </div>
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-brand" aria-label="Welcome">
          <div className="auth-hello">
            <button
              type="button"
              className="floppy-btn"
              onClick={speak}
              aria-label="Floppy: say something else"
              aria-controls="auth-say"
            >
              <FloppyFace mood={mood} size={180} />
            </button>
            <div className="bubble side pop" id="auth-say" key={pop} aria-live="polite">
              {phrases[phraseAt % phrases.length]}
            </div>
          </div>

          <h1 className="auth-headline">Plan your term. Swap smart. Graduate on time.</h1>

          <ul className="auth-points">
            <li>
              <i className="ic ic-cal lg" aria-hidden="true" />
              <b>Your schedule</b>See your lecture, tutorial, and lab slots in one weekly schedule.
            </li>
            <li>
              <i className="ic ic-swap lg" aria-hidden="true" />
              <b>Changes &amp; swaps</b>Ask for a slot or tutorial group change.
            </li>
            <li>
              <i className="ic ic-grad lg" aria-hidden="true" />
              <b>Graduation</b>Follow your plan and exit-exam request to the finish.
            </li>
          </ul>

          <section className={`win auth-log${open ? '' : ' closed'}`} aria-labelledby="log-title">
            <div className="win-t">
              <span className="t" id="log-title">
                <i className="ic ic-disk" aria-hidden="true" />
                Boot.log
              </span>
              {shown > 1 && (
                <button
                  type="button"
                  className="log-tog"
                  aria-expanded={open}
                  aria-controls="auth-log-body"
                  aria-label={open ? 'Show the newest line only' : 'Show the whole log'}
                  onClick={() => setOpen((v) => !v)}
                >
                  <span aria-hidden="true">{open ? '−' : '+'}</span>
                </button>
              )}
            </div>
            <div className="bootlog" id="auth-log-body" ref={bodyRef} aria-live="polite">
              {log.slice(0, shown).map((line) => (
                <p key={line} className="new">
                  {line}
                </p>
              ))}
            </div>
          </section>
        </section>

        <section className="auth-panel">{children}</section>
      </main>
    </div>
  );
}
