import { useEffect, useRef, useState } from 'react';
import FloppyFace from './FloppyFace.jsx';
import petGif from '../../assets/floppy-pet.gif';
import './s3.css';

const PET_AT = 10;
const IDLE_MS = 5000;
const BYE_LINE = 'Okay, back to work.';
const MAX_HEARTS = 15;
// The petting gif: 112 px square, 5 frames of 60 ms. It plays two loops per pet.
const PET_GIF_MS = 600;
const UNLOCK_LINE = '…okay, fine. You can pet me now.';
const PET_LINES = [
  'Hehe, that tickles!',
  '01001100 01001111 01010110 01000101. That means love.',
  'Purr… wait, disks don’t purr.',
  'More pets, fewer deadlines.',
  '*happy whirring*',
  'You’re my favourite user. Don’t tell the others.'
];

export default function AuthFrame({ phrases, mood = 'happy', children }) {
  const [phraseAt, setPhraseAt] = useState(0);
  const [pop, setPop] = useState(0);
  const [clicks, setClicks] = useState(0);
  const [petLine, setPetLine] = useState('');
  const [blush, setBlush] = useState(false);
  const [hearts, setHearts] = useState([]);
  const [patKey, setPatKey] = useState(0);
  const patTimer = useRef(null);
  const petAt = useRef(0);
  const heartId = useRef(0);
  const blushTimer = useRef(null);
  const idleTimer = useRef(null);
  const phraseKey = phrases.join('\n');
  const petting = clicks >= PET_AT;

  useEffect(() => {
    setPhraseAt(0);
    setPetLine('');
  }, [phraseKey]);

  useEffect(
    () => () => {
      clearTimeout(blushTimer.current);
      clearTimeout(idleTimer.current);
      clearTimeout(patTimer.current);
    },
    []
  );

  const pet = () => {
    // A new key restarts the gif from its first frame on every pet.
    setPatKey((k) => k + 1);
    clearTimeout(patTimer.current);
    patTimer.current = setTimeout(() => setPatKey(0), PET_GIF_MS);
    setPetLine(PET_LINES[petAt.current % PET_LINES.length]);
    petAt.current += 1;
    setBlush(true);
    clearTimeout(blushTimer.current);
    blushTimer.current = setTimeout(() => setBlush(false), 1000);
    const count = 3 + Math.floor(Math.random() * 3);
    const fresh = Array.from({ length: count }, (_, i) => ({ id: (heartId.current += 1), spot: `h${((i + petAt.current) % 5) + 1}` }));
    setHearts((list) => [...list, ...fresh].slice(-MAX_HEARTS));
  };

  const restartIdle = (unlocked) => {
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      setClicks(0);
      petAt.current = 0;
      if (!unlocked) return;
      setPetLine(BYE_LINE);
      setPop((n) => n + 1);
    }, IDLE_MS);
  };

  const speak = () => {
    setPop((n) => n + 1);
    if (petting) {
      pet();
      restartIdle(true);
      return;
    }
    const next = clicks + 1;
    setClicks(next);
    restartIdle(next >= PET_AT);
    if (next >= PET_AT) {
      setPetLine(UNLOCK_LINE);
      return;
    }
    setPetLine('');
    setPhraseAt((n) => (n + 1) % phrases.length);
  };

  const dropHeart = (id) => setHearts((list) => list.filter((h) => h.id !== id));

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
            <span className="auth-pet">
              <button
                type="button"
                className={`floppy-btn${petting ? ' petting' : ''}${patKey ? ' patted' : ''}`}
                onClick={speak}
                aria-label={petting ? 'Pet Floppy' : 'Floppy: say something else'}
                aria-controls="auth-say"
              >
                <FloppyFace mood={blush ? 'blush' : mood} size={180} />
                {patKey > 0 && <img key={patKey} className="auth-petgif" src={petGif} alt="" aria-hidden="true" />}
              </button>
              {hearts.map((h) => (
                <span key={h.id} className={`auth-heart ${h.spot}`} aria-hidden="true" onAnimationEnd={() => dropHeart(h.id)} />
              ))}
            </span>
            <div className="bubble side pop" id="auth-say" key={pop} aria-live="polite">
              {petLine || phrases[phraseAt % phrases.length]}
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
