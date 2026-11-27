import { useEffect, useState } from 'react';
import FloppyFace from './FloppyFace.jsx';
import './s3.css';

export default function AuthFrame({ phrases, mood = 'happy', children }) {
  const [phraseAt, setPhraseAt] = useState(0);
  const [pop, setPop] = useState(0);
  const phraseKey = phrases.join('\n');

  useEffect(() => {
    setPhraseAt(0);
  }, [phraseKey]);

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
      </header>

      <main className="auth-main">
        <section className="auth-brand" aria-label="Welcome">
          <div className="auth-hello">
            <button type="button" className="floppy-btn" onClick={speak} aria-label="Floppy: say something else" aria-controls="auth-say">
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
        </section>

        <section className="auth-panel">{children}</section>
      </main>
    </div>
  );
}
