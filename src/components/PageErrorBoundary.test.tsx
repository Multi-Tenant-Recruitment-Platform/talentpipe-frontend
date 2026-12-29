import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as staleBuild from '../utils/staleBuild';
import { PageErrorBoundary } from './PageErrorBoundary';

const MISSING = 'Failed to fetch dynamically imported module: http://localhost/assets/ApplyPage-old.js';

function renderBrokenPage(message: string) {
  const Broken = lazy(() => Promise.reject(new Error(message)));
  return render(
    <MemoryRouter initialEntries={['/broken']}>
      <Link to="/fine">go elsewhere</Link>
      <PageErrorBoundary>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/broken" element={<Broken />} />
            <Route path="/fine" element={<p>a working page</p>} />
          </Routes>
        </Suspense>
      </PageErrorBoundary>
    </MemoryRouter>,
  );
}

describe('PageErrorBoundary', () => {
  const reload = vi.spyOn(staleBuild, 'reloadPage');

  beforeEach(() => {
    sessionStorage.clear();
    reload.mockReset();
    // React logs every caught error; the failures here are deliberate.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.mocked(console.error).mockRestore());

  it('reloads once when a deploy has replaced the page file', async () => {
    renderBrokenPage(MISSING);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    expect(screen.getByRole('status', { name: 'Loading page' })).toBeInTheDocument();
  });

  it('stops and explains when the file is still missing after the reload', async () => {
    staleBuild.claimReload();
    renderBrokenPage(MISSING);
    expect(await screen.findByRole('heading', { name: /this page didn.t load/i })).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads by itself for a bug in the page', async () => {
    renderBrokenPage('Cannot read properties of undefined');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it('clears the message when the user goes to another page', async () => {
    renderBrokenPage('Cannot read properties of undefined');
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('link', { name: 'go elsewhere' }));
    expect(await screen.findByText('a working page')).toBeInTheDocument();
  });
});
