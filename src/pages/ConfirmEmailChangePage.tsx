import { Alert } from '../components/ui/Alert';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { candidatesApi } from '../api/candidates';
import { apiErrorMessage } from '../api/client';
import { AuthShell } from '../components/AuthShell';
import { AuthHeading } from '../components/auth/AuthHeading';

type Status = 'confirming' | 'success' | 'error';

export function ConfirmEmailChangePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token'));
  const [status, setStatus] = useState<Status>('confirming');
  const [message, setMessage] = useState('');
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current) {
      return;
    }
    attempted.current = true;
    if (!token) {
      setStatus('error');
      setMessage('This confirmation link is missing its token.');
      return;
    }
    setSearchParams({}, { replace: true });
    candidatesApi
      .confirmEmailChange(token)
      .then(() => setStatus('success'))
      .catch((err: unknown) => {
        setStatus('error');
        setMessage(apiErrorMessage(err, 'This confirmation link is invalid or expired.'));
      });
  }, [token, setSearchParams]);

  return (
    <AuthShell>
      {status === 'confirming' && (
        <AuthHeading title="Confirming your new email…">This only takes a moment.</AuthHeading>
      )}
      {status === 'success' && (
        <>
          <AuthHeading title="Email updated">
            Your email address has been changed and active sessions were signed out for your security.
          </AuthHeading>
          <div className="mt-6">
            <Link to="/login" className="font-medium text-primary-600 hover:underline">
              Sign in with your new email
            </Link>
          </div>
        </>
      )}
      {status === 'error' && (
        <>
          <AuthHeading title="Could not update email" />
          <div className="mt-6">
            <Alert tone="error">{message}</Alert>
          </div>
        </>
      )}
    </AuthShell>
  );
}
