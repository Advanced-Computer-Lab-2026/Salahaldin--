import FloppyFace from './s3/FloppyFace.jsx';
import './s3/s3.css';

/* Board N8: system pages (loading, can't reach the server, not found, wrong role) in the section 3 style.
   mood: Floppy's face. Defaults: loading → asleep, otherwise worried. */
export default function FullPageStatus({ title, message, loading = false, action, mood, label = 'System' }) {
  const face = mood || (loading ? 'asleep' : 'worried');
  return (
    <div className="app solo s3">
      <header className="menubar">
        <div className="logo">
          <span className="lg" />
          CAMPUS/OS
        </div>
        <div className="term">GUC · WINTER 2026</div>
      </header>
      <main className="sys-main">
        <section className="win sys-win" role={loading ? 'status' : undefined} aria-labelledby="sys-title">
          <div className="win-t wt">
            <span className="t">{label}</span>
          </div>
          <div className="sys-b">
            <FloppyFace mood={face} size={96} />
            <h1 className="sys-h" id="sys-title">
              {title}
              {loading && '…'}
            </h1>
            {message && <p className="sys-p">{message}</p>}
            {action && <div className="sys-acts">{action}</div>}
          </div>
        </section>
      </main>
    </div>
  );
}
