export function SemesterStrip({ semesters = [], label }) {
  const done = semesters.filter((s) => s.state === 'done').map((s) => s.number);
  const now = semesters.find((s) => s.state === 'now');
  const text =
    label ||
    [
      done.length ? `Semesters ${done[0]} to ${done[done.length - 1]} done` : null,
      now ? `${now.number} now` : null,
      semesters.some((s) => s.state === 'next') ? 'the rest ahead' : null
    ]
      .filter(Boolean)
      .join(', ');
  return (
    <div className="pg-sem" role="img" aria-label={text}>
      {semesters.map((s) => (
        <span key={s.number} className={`pg-t ${s.state}`}>
          <b>{s.number}</b>
          <span>{s.state === 'now' ? 'now' : s.hours != null && s.state === 'done' ? `${s.hours} h` : ' '}</span>
        </span>
      ))}
    </div>
  );
}

export default function GpaPlate({ gpa, standing, summary, info, semesters = [] }) {
  const value = gpa != null && Number.isFinite(Number(gpa)) ? Number(gpa).toFixed(2) : '—';
  return (
    <section className="win prog" aria-label="GPA and semesters">
      <div className="pg-gpa">
        <span className="k">GPA</span>
        <b>{value}</b>
        {standing && <span>{standing}</span>}
      </div>
      <div className="pg-map">
        {info ? (
          <div className="pg-top">
            <span>{info[0]}</span>
            <span>{info[1]}</span>
          </div>
        ) : (
          <div className="pg-top">
            <span className="k">Semesters</span>
            {summary && <span>{summary}</span>}
          </div>
        )}
        {semesters.length > 0 && <SemesterStrip semesters={semesters} />}
      </div>
    </section>
  );
}
