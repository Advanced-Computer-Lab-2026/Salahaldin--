import '../ui/EmptyState.css';

const FACES = {
  happy: <path fill="#1B1A2E" d="M5 10h1v2H5zM10 10h1v2h-1zM5 13h1v1H5zM10 13h1v1h-1zM6 14h4v1H6z" />,
  asleep: (
    <>
      <path fill="#1B1A2E" d="M4 11h2v1H4zM10 11h2v1h-2zM7 14h2v1H7z" />
      <path fill="#1B1A2E" d="M12 6h2v1h-1v1h1v1h-2V8h1V7h-1z" />
    </>
  ),
  blush: (
    <>
      <path fill="#1B1A2E" d="M4 11h1v1H4zM5 10h1v1H5zM6 11h1v1H6zM9 11h1v1H9zM10 10h1v1h-1zM11 11h1v1h-1zM6 13h1v1H6zM9 13h1v1H9zM7 14h2v1H7z" />
      <path fill="#C2391A" fillOpacity=".55" d="M3 12h2v1H3zM11 12h2v1h-2z" />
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

export function S3State({ mood = 'happy', title, children, action }) {
  const face = mood === 'worried' ? 'worried' : 'happy';
  return (
    <div className="es" role={face === 'worried' ? 'alert' : 'status'}>
      <FloppyFace mood={face} size={40} />
      <div className="es-t">
        {title && <b className="px">{title}</b>}
        {children && <span>{children}</span>}
      </div>
      {action && <div className="es-a">{action}</div>}
    </div>
  );
}
