import Floppy from './ui/Floppy.jsx';

export default function FullPageStatus({ title, message, loading = false, action }) {
  return (
    <div className="app solo">
      <header className="menubar">
        <div className="logo">
          <span className="lg" />
          CAMPUS/OS
        </div>
      </header>
      <main className="main" style={{ alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <section className="win" style={{ width: 'min(560px, 100%)' }} role={loading ? 'status' : undefined}>
          <div className="win-b col" style={{ gap: 16, alignItems: 'center', textAlign: 'center', padding: 28 }}>
            <Floppy size={96} />
            <b className="px" style={{ fontSize: 13 }}>
              {title}
              {loading && <span className="cur" style={{ marginLeft: 8 }} />}
            </b>
            {message && <span>{message}</span>}
            {action}
          </div>
        </section>
      </main>
      <footer className="keybar" />
    </div>
  );
}