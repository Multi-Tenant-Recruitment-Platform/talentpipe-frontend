import { Alert } from '../components/ui/Alert';
import { Link } from 'react-router-dom';
import { candidatesApi } from '../api/candidates';
import { useOneShotTokenAction } from '../auth/useOneShotTokenAction';
import { AuthShell } from '../components/AuthShell';
import { AuthHeading } from '../components/auth/AuthHeading';

export function ConfirmEmailChangePage() {
  const { status, message } = useOneShotTokenAction(
    candidatesApi.confirmEmailChange,
    'This confirmation link is missing its token.',
    'This confirmation link is invalid or expired.',
  );

  return (
    <AuthShell>
      {status === 'pending' && (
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
