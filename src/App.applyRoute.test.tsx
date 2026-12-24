import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { authContextMock, makeUser, setAuth } from './test/authHarness';

vi.mock('./auth/AuthContext', () => authContextMock);
vi.mock('./pages/ApplyPage', () => ({ ApplyPage: () => <p>the application form</p> }));
vi.mock('./components/Layout', async () => {
  const { Outlet, useLocation } = await import('react-router-dom');
  return {
    Layout: () => (
      <>
        <output data-testid="path">{useLocation().pathname}</output>
        <Outlet />
      </>
    ),
  };
});
vi.mock('./pages/JobsPage', () => ({ JobsPage: () => <p>the job board</p> }));
vi.mock('./pages/JobDetailPage', () => ({ JobDetailPage: () => <p>the job advert</p> }));

const { default: App } = await import('./App');

const renderApply = () =>
  render(
    <MemoryRouter initialEntries={['/jobs/some-job/apply']}>
      <App />
    </MemoryRouter>,
  );

describe('/jobs/:jobKey/apply', () => {
  it('opens for a signed-in candidate', async () => {
    setAuth({ user: makeUser({ role: 'CANDIDATE' }) });
    renderApply();
    expect(await screen.findByText('the application form')).toBeInTheDocument();
  });

  it('asks a signed-out visitor to sign in first', async () => {
    setAuth({ user: null });
    renderApply();
    await waitFor(() => expect(screen.getByTestId('path')).not.toHaveTextContent('/apply'));
    expect(screen.queryByText('the application form')).not.toBeInTheDocument();
  });

  it('sends a company user to the advert, which explains why they cannot apply', async () => {
    setAuth({ user: makeUser({ role: 'COMPANY_ADMIN' }) });
    renderApply();
    expect(await screen.findByText('the job advert')).toBeInTheDocument();
    expect(screen.getByTestId('path')).toHaveTextContent(/^\/jobs\/some-job$/);
  });
});
