import { act, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_DENIED_EVENT, api, refreshSession } from '../api/client';
import { tokenStore } from '../api/tokenStore';
import type { UserResponse } from '../api/types';
import { makeUser } from '../test/authHarness';
import { resetActiveTenantForTests } from '../tenant/activeTenant';
import { AuthProvider, useAuth } from './AuthContext';

/**
 * Permissions follow a role change without a reload: a refusal from the
 * server makes the session read the signed-in user again.
 */

type Route = (config: InternalAxiosRequestConfig) => { status: number; data: unknown };

/** Points the real API client at answers this test writes. */
function serve(route: Route) {
  const adapter: AxiosAdapter = async (config) => {
    const { status, data } = route(config);
    const response = { data, status, statusText: String(status), headers: {}, config };
    if (status >= 400) {
      throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, null, response);
    }
    return response;
  };
  api.defaults.adapter = adapter;
}

const originalAdapter = api.defaults.adapter;

function Probe() {
  const { user } = useAuth();
  return <p data-testid="permissions">{user ? (user.permissions ?? []).join(',') : 'signed out'}</p>;
}

const signedIn = (permissions: string[]): UserResponse => makeUser({ roleId: 'r-1', permissions });

beforeEach(() => {
  localStorage.clear();
  resetActiveTenantForTests();
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
  tokenStore.clear();
  resetActiveTenantForTests();
  vi.restoreAllMocks();
});

describe('the API client', () => {
  it('announces a refusal the screen did not expect', async () => {
    const heard = vi.fn();
    window.addEventListener(ACCESS_DENIED_EVENT, heard);
    serve(() => ({ status: 403, data: { code: 'ACCESS_DENIED', message: 'Access denied' } }));

    await expect(api.get('/roles')).rejects.toBeInstanceOf(AxiosError);
    expect(heard).toHaveBeenCalledTimes(1);

    // A refusal that is about the account, not its permissions, is not one.
    serve(() => ({ status: 403, data: { code: 'ACCOUNT_LOCKED', message: 'Locked' } }));
    await expect(api.get('/roles')).rejects.toBeInstanceOf(AxiosError);
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(ACCESS_DENIED_EVENT, heard);
  });
});

describe('the session', () => {
  it('shares one refresh request across concurrent restores so the rotating cookie is spent once', async () => {
    let calls = 0;
    serve((config) => {
      if (config.url === '/auth/refresh') {
        calls += 1;
        return {
          status: 200,
          data: { accessToken: 'a-1', expiresIn: 900, user: signedIn(['team.view']) },
        };
      }
      return { status: 404, data: {} };
    });

    const [first, second] = await Promise.all([refreshSession(), refreshSession()]);

    expect(calls).toBe(1);
    expect(first.status).toBe('ok');
    expect(second.status).toBe('ok');
    if (first.status === 'ok' && second.status === 'ok') {
      expect(first.auth.accessToken).toBe('a-1');
      expect(second.auth.accessToken).toBe('a-1');
    }
    expect(tokenStore.getAccessToken()).toBe('a-1');
  });

  it('reads the user again after a refusal, once for a burst of them', async () => {
    let meCalls = 0;
    serve((config) => {
      if (config.url === '/auth/refresh') {
        return {
          status: 200,
          data: { accessToken: 'a-1', expiresIn: 900, user: signedIn(['team.view']) },
        };
      }
      if (config.url === '/auth/me') {
        meCalls += 1;
        return { status: 200, data: signedIn(['team.view', 'roles.manage']) };
      }
      return { status: 404, data: {} };
    });
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('permissions')).toHaveTextContent('team.view'));

    act(() => {
      window.dispatchEvent(new Event(ACCESS_DENIED_EVENT));
      window.dispatchEvent(new Event(ACCESS_DENIED_EVENT));
      window.dispatchEvent(new Event(ACCESS_DENIED_EVENT));
    });

    await waitFor(() => expect(screen.getByTestId('permissions')).toHaveTextContent('team.view,roles.manage'));
    expect(meCalls).toBe(1);
  });

  it('keeps the saved session when the server cannot be asked, and drops it when refused', async () => {
    let status = 502;
    serve(() => ({ status, data: {} }));
    tokenStore.setAccessToken('cached');
    const first = render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('permissions')).toHaveTextContent('signed out'));
    expect(tokenStore.getAccessToken()).toBe('cached');
    first.unmount();

    status = 401;
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(tokenStore.getAccessToken()).toBeNull());
  });

  it('spends the refresh token once, however many requests find the access token expired', async () => {
    let refreshes = 0;
    serve((config) => {
      if (config.url === '/auth/refresh') {
        refreshes += 1;
        expect(config.headers.Authorization).toBeUndefined();
        return { status: 200, data: { accessToken: 'new', tokenType: 'Bearer', user: signedIn([]) } };
      }
      return config.headers.Authorization === 'Bearer new' ? { status: 200, data: 'ok' } : { status: 401, data: {} };
    });
    tokenStore.setAccessToken('old');

    const answers = await Promise.all([api.get('/jobs'), api.get('/team'), api.get('/roles')]);

    expect(answers.map((answer) => answer.data as string)).toEqual(['ok', 'ok', 'ok']);
    expect(refreshes).toBe(1);
    expect(tokenStore.getAccessToken()).toBe('new');
  });

  it('does nothing for a refusal while signed out', async () => {
    let meCalls = 0;
    serve((config) => {
      if (config.url === '/auth/me') meCalls += 1;
      return { status: 404, data: {} };
    });
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('permissions')).toHaveTextContent('signed out'));

    act(() => {
      window.dispatchEvent(new Event(ACCESS_DENIED_EVENT));
    });

    expect(meCalls).toBe(0);
  });
});
