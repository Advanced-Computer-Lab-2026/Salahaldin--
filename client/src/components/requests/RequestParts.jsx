import { Link } from 'react-router-dom';
import Window from '../ui/Window.jsx';
import { decisionText } from './requestCells.jsx';
import { formatDateTime } from '../../utils/formatDate.js';
import './RequestParts.css';

// Shared pieces of the request and plan details pages (req 68-69, 109, 113-115).

export function LoadingWindow({ title, text }) {
  return (
    <Window title={title} icon="file">
      <div className="col request-state" role="status">
        <p className="px" style={{ margin: 0, fontSize: 13 }}>
          {text}
          <span className="cur" style={{ marginLeft: 8 }} />
        </p>
      </div>
    </Window>
  );
}

export function LoadError({ error, onRetry, backTo, backLabel }) {
  const missing = error.status === 404 || error.status === 400;
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col" style={{ gap: 8 }}>
        <b className="px">{missing ? 'Not found' : error.status === 403 ? 'You cannot open this' : 'Could not load this page'}</b>
        <span>{missing ? 'It does not exist or you are not allowed to see it. Go back and pick one from the list.' : error.message}</span>
        <div className="row">
          {!missing && error.status !== 403 && (
            <button type="button" className="btn sm" onClick={onRetry}>
              <i className="ic ic-clock" aria-hidden="true" />
              Try again
            </button>
          )}
          <Link className="btn sm" to={backTo}>
            <i className="ic ic-left" aria-hidden="true" />
            {backLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}

export function DecisionResult({ item }) {
  if (!item.respondedAt) return null;
  const tone = item.status === 'Approved' || item.status === 'Accepted' ? 'green' : '';
  return (
    <Window title="Coordinator decision" icon="check">
      <div className="col" style={{ gap: 14 }}>
        <div className="row wrap" style={{ gap: 14 }}>
          <span className={`stamp ${tone}`.trim()}>{item.status === 'Draft' ? 'Returned' : item.status}</span>
          <span className="mut">{decisionText(item)}</span>
        </div>
        <dl className="dl">
          <dt>Response note</dt>
          <dd className="request-text">{item.responseNote || '—'}</dd>
          <dt>Decided on</dt>
          <dd>{formatDateTime(item.respondedAt)}</dd>
        </dl>
      </div>
    </Window>
  );
}
