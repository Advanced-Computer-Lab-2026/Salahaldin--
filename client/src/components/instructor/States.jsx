import EmptyState from '../ui/EmptyState.jsx';

export function NotReady({ what }) {
  return (
    <EmptyState mood="asleep" title="Not available yet" role="status">
      {`${what} can't be shown yet: the server doesn't offer it yet. Nothing is wrong with your account.`}
    </EmptyState>
  );
}

export function LoadFailed({ what, error, onRetry }) {
  return (
    <div className="alert" role="alert">
      <i className="ic ic-warn lg" aria-hidden="true" />
      <div className="col u-gap-8">
        <b className="px">{`Could not load ${what}`}</b>
        <span>{error}</span>
        <div>
          <button type="button" className="btn sm" onClick={onRetry}>
            <i className="ic ic-clock" aria-hidden="true" />
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}

export function Loading({ what }) {
  return (
    <p className="px" role="status">
      {`Loading ${what}`}
      <span className="cur" />
    </p>
  );
}
