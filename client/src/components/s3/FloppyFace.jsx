/*
 * Section 3 copy of Floppy with moods (rules board, rule 5): asleep = nothing here, worried = error,
 * happy = done. Eyes and mouth sit a pixel row apart. The shared components/ui/Floppy.jsx is not changed
 * (see docs/UI_REVOLUTION_SECTION3_CONFLICTS.md, row 9).
 */
const FACES = {
  happy: <path fill="#1B1A2E" d="M5 10h1v2H5zM10 10h1v2h-1zM5 13h1v1H5zM10 13h1v1h-1zM6 14h4v1H6z" />,
  asleep: (
    <>
      <path fill="#1B1A2E" d="M4 11h2v1H4zM10 11h2v1h-2zM7 14h2v1H7z" />
      <path fill="#1B1A2E" d="M12 6h2v1h-1v1h1v1h-2V8h1V7h-1z" />
    </>
  ),
  worried: (
    <>
      <path fill="#1B1A2E" d="M5 10h1v2H5zM10 10h1v2h-1zM6 13h4v1H6zM5 14h1v1H5zM10 14h1v1h-1z" />
      <path fill="#2B59C3" d="M12 10h1v2h-1z" />
    </>
  )
};

export default function FloppyFace({ mood = 'happy', size = 64 }) {
  return (
    <svg className={`s3-flop flop-${mood}`} viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      <path fill="#1B1A2E" d="M0 0h13l3 3v13H0z" />
      <path fill="#2B59C3" d="M1 1h12l2 2v12H1z" />
      <path fill="#C9CDD8" d="M4 1h8v5H4z" />
      <path fill="#1B1A2E" d="M9 2h2v3H9z" />
      <path fill="#F4EBD3" d="M3 9h10v6H3z" />
      {FACES[mood]}
    </svg>
  );
}

/* Empty / no-match / load-error block with Floppy's mood. */
export function S3State({ mood = 'asleep', children, action }) {
  return (
    <div className="nomatch" role={mood === 'worried' ? 'alert' : 'status'}>
      <FloppyFace mood={mood} size={64} />
      <span>{children}</span>
      {action}
    </div>
  );
}
