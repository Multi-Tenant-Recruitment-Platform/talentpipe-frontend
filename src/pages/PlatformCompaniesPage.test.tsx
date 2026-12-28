import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlatformCompany } from '../api/types';
import { authContextMock, makeUser, setAuth } from '../test/authHarness';
import { axiosError } from '../test/http';


vi.mock('../auth/AuthContext', () => authContextMock);

const listCompanies = vi.fn<() => Promise<PlatformCompany[]>>();
const suspend = vi.fn<(tenantId: string, reason: string) => Promise<PlatformCompany>>();
const reactivate = vi.fn<(tenantId: string, reason: string) => Promise<PlatformCompany>>();
vi.mock('../api/platform', () => ({
  platformApi: { listCompanies, suspend, reactivate, history: vi.fn() },
}));

const { PlatformCompaniesPage } = await import('./PlatformCompaniesPage');

const ADMIN = makeUser({
  id: 'platform-1',
  tenantId: null,
  tenantName: null,
  role: 'SUPER_ADMIN',
  roleName: 'Super Admin',
  firstName: 'Platform',
  lastName: 'Admin',
  email: 'platform@talentpipe.test',
  permissions: [],
});

const ACTIVE: PlatformCompany = {
  id: 't-acme',
  name: 'Acme Corp',
  subdomain: 'acme',
  planTier: 'GROWTH',
  status: 'ACTIVE',
  createdAt: '2026-01-15T10:00:00Z',
  lastAction: null,
  lastReason: null,
  lastChangedAt: null,
  lastActorId: null,
};

const SUSPENDED: PlatformCompany = {
  id: 't-globex',
  name: 'Globex Ltd',
  subdomain: 'globex',
  planTier: 'FREE',
  status: 'SUSPENDED',
  createdAt: '2026-02-01T10:00:00Z',
  lastAction: 'SUSPENDED',
  lastReason: 'Verify billing details',
  lastChangedAt: '2026-03-01T10:00:00Z',
  lastActorId: 'p-1',
};

const CANCELLED: PlatformCompany = {
  id: 't-initech',
  name: 'Initech',
  subdomain: 'initech',
  planTier: 'FREE',
  status: 'CANCELLED',
  createdAt: '2025-12-01T10:00:00Z',
  lastAction: null,
  lastReason: null,
  lastChangedAt: null,
  lastActorId: null,
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/platform']}>
      <PlatformCompaniesPage />
    </MemoryRouter>,
  );
}

const rowFor = (name: RegExp) => screen.getByRole('row', { name });

beforeEach(() => {
  vi.clearAllMocks();
  setAuth({ user: ADMIN, initializing: false });
  listCompanies.mockResolvedValue([ACTIVE, SUSPENDED, CANCELLED]);
});

afterEach(cleanup);

describe('platform company controls', () => {
  it('lists every company with its status, latest reason and only the actions that apply', async () => {
    renderPage();

    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    const acme = rowFor(/Acme Corp/);
    expect(within(acme).getByTestId('company-status')).toHaveTextContent('Active');
    expect(within(acme).getByRole('button', { name: 'Suspend Acme Corp' })).toBeInTheDocument();

    const globex = rowFor(/Globex Ltd/);
    expect(within(globex).getByTestId('company-status')).toHaveTextContent('Suspended');
    expect(within(globex).getByText('Verify billing details')).toBeInTheDocument();
    expect(within(globex).getByRole('button', { name: 'Reactivate Globex Ltd' })).toBeInTheDocument();

    const initech = rowFor(/Initech/);
    expect(within(initech).getByTestId('company-status')).toHaveTextContent('Cancelled');
    expect(within(initech).queryByRole('button')).not.toBeInTheDocument();
    expect(within(initech).getByText('No actions')).toBeInTheDocument();
  });

  it('requires a reason before suspending, then updates the row and announces the result', async () => {
    const user = userEvent.setup();
    const suspended = {
      ...ACTIVE,
      status: 'SUSPENDED',
      lastAction: 'SUSPENDED' as const,
      lastReason: 'Verify billing details',
      lastChangedAt: '2026-03-02T10:00:00Z',
      lastActorId: 'platform-1',
    };
    suspend.mockResolvedValue(suspended);
    renderPage();
    await screen.findByText('Acme Corp');

    await user.click(screen.getByRole('button', { name: 'Suspend Acme Corp' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Suspend company' }));
    expect(await screen.findByText('Give a reason for this action.')).toBeInTheDocument();
    expect(suspend).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Reason for suspending/), '  Verify billing details  ');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Suspend company' }));

    await waitFor(() => expect(suspend).toHaveBeenCalledWith('t-acme', 'Verify billing details'));
    await waitFor(() =>
      expect(within(rowFor(/Acme Corp/)).getByTestId('company-status')).toHaveTextContent('Suspended'),
    );
    expect(within(rowFor(/Acme Corp/)).getByText('Verify billing details')).toBeInTheDocument();
    expect(within(rowFor(/Acme Corp/)).getByRole('button', { name: 'Reactivate Acme Corp' })).toBeInTheDocument();
    expect(await screen.findByText(/Acme Corp suspended/)).toBeInTheDocument();
  });

  it('reactivates a suspended company with its required reason', async () => {
    const user = userEvent.setup();
    reactivate.mockResolvedValue({
      ...SUSPENDED,
      status: 'ACTIVE',
      lastAction: 'REACTIVATED',
      lastReason: 'Billing resolved',
      lastChangedAt: '2026-03-03T10:00:00Z',
      lastActorId: 'platform-1',
    });
    renderPage();
    await screen.findByText('Globex Ltd');

    await user.click(screen.getByRole('button', { name: 'Reactivate Globex Ltd' }));
    await user.type(screen.getByLabelText(/Reason for reactivating/), 'Billing resolved');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reactivate company' }));

    await waitFor(() => expect(reactivate).toHaveBeenCalledWith('t-globex', 'Billing resolved'));
    await waitFor(() =>
      expect(within(rowFor(/Globex Ltd/)).getByTestId('company-status')).toHaveTextContent('Active'),
    );
    expect(within(rowFor(/Globex Ltd/)).getByRole('button', { name: 'Suspend Globex Ltd' })).toBeInTheDocument();
    expect(await screen.findByText(/Globex Ltd reactivated/)).toBeInTheDocument();
  });

  it('keeps the dialog open with the typed reason when the server refuses the action', async () => {
    const user = userEvent.setup();
    const refusal = {
      ...axiosError(422, 'This company is already suspended.'),
      isAxiosError: true,
    };
    suspend.mockRejectedValue(refusal);
    renderPage();
    await screen.findByText('Acme Corp');

    await user.click(screen.getByRole('button', { name: 'Suspend Acme Corp' }));
    const dialog = await screen.findByRole('dialog');
    const reason = within(dialog).getByLabelText(/Reason for suspending/);
    await user.type(reason, 'Verify billing details');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend company' }));

    expect(await within(dialog).findByText('This company is already suspended.')).toBeInTheDocument();
    expect(reason).toHaveValue('Verify billing details');
    expect(within(rowFor(/Acme Corp/)).getByTestId('company-status')).toHaveTextContent('Active');
  });

  it('offers a retry when loading fails', async () => {
    const user = userEvent.setup();
    listCompanies.mockRejectedValueOnce(axiosError(500, 'Server unavailable'));
    renderPage();

    expect(await screen.findByText('Server unavailable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Acme Corp')).toBeInTheDocument();
    expect(listCompanies).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when no companies exist yet', async () => {
    listCompanies.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('No companies yet')).toBeInTheDocument();
  });
});
