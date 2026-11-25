const TONE = { good: 'tk-g', bad: 'tk-r' };

export default function Timeline({ label, events = [] }) {
  return (
    <div className="tl" role="list" aria-label={label}>
      {events.map((event, index) => (
        <div
          key={event.key ?? index}
          role="listitem"
          className={[event.now ? 'on' : '', TONE[event.tone] || ''].filter(Boolean).join(' ') || undefined}
          aria-current={event.now ? 'step' : undefined}
        >
          <b>{event.title}</b>
          {event.text && <span>{event.text}</span>}
          <span className="when">{event.when}</span>
        </div>
      ))}
    </div>
  );
}
