import { useNavigate } from 'react-router-dom';
import FullPageStatus from '../components/FullPageStatus.jsx';

export default function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <FullPageStatus
      label="Error 404"
      mood="asleep"
      title="Page not found"
      message="This page does not exist or was moved. Check the address, or go back to your home page."
      action={
        <>
          <button type="button" className="btn" onClick={() => navigate(-1)}>
            <i className="ic ic-left" aria-hidden="true" />
            Back
          </button>
          <button type="button" className="btn pri" onClick={() => navigate('/')}>
            <i className="ic ic-home" aria-hidden="true" />
            Go to my home page
          </button>
        </>
      }
    />
  );
}
