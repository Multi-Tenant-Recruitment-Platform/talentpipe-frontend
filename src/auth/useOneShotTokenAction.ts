import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiErrorMessage } from '../api/client';

export type TokenActionStatus = 'pending' | 'success' | 'error';

/**
 * Runs a single-use query-string token action once on mount, strips `?token=`
 * from the address bar immediately, and tracks pending/success/error state.
 */
export function useOneShotTokenAction(
  run: (token: string) => Promise<unknown>,
  missingTokenMessage: string,
  fallbackErrorMessage: string,
): { status: TokenActionStatus; message: string } {
  const [searchParams, setSearchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token'));
  const [status, setStatus] = useState<TokenActionStatus>(() => (token ? 'pending' : 'error'));
  const [message, setMessage] = useState(() => (token ? '' : missingTokenMessage));
  const attempted = useRef(false);

  useEffect(() => {
    if (attempted.current || !token) {
      return;
    }
    attempted.current = true;
    setSearchParams({}, { replace: true });
    run(token)
      .then(() => setStatus('success'))
      .catch((err: unknown) => {
        setStatus('error');
        setMessage(apiErrorMessage(err, fallbackErrorMessage));
      });
  }, [token, run, setSearchParams, fallbackErrorMessage]);

  return { status, message };
}
