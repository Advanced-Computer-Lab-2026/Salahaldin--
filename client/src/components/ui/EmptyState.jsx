import FloppyFace from '../s3/FloppyFace.jsx';
import './EmptyState.css';

export default function EmptyState({ title, children, action, mood = 'happy', className = '' }) {
  return (
    <div className={`es ${className}`.trim()}>
      <FloppyFace mood={mood} size={40} />
      <div className="es-t">
        {title && <b className="px">{title}</b>}
        {children && <span>{children}</span>}
      </div>
      {action && <div className="es-a">{action}</div>}
    </div>
  );
}
