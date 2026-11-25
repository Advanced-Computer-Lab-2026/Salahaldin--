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
      <main className="main u-ai-center u-jc-center u-p-24">
        <section className="win u-w-560max" role={loading ? 'status' : undefined}>
          <div className="win-b col u-gap-16 u-ai-center u-ta-center u-p-28">
            <Floppy size={96} />
            <b className="px u-fs-13">
              {title}
              {loading && <span className="cur u-ml-8" />}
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