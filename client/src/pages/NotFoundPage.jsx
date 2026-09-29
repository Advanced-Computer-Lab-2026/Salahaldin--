import { Link } from 'react-router-dom';
import FullPageStatus from '../components/FullPageStatus.jsx';

export default function NotFoundPage() {
  return (
    <FullPageStatus
      title="Page not found"
      message="This page does not exist or was moved."
      action={
        <Link className="btn pri" to="/">
          <i className="ic ic-home" aria-hidden="true" />
          Go to my home page
        </Link>
      }
    />
  );
}