import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CvMatchSource } from '../../api/types';
import { makeVacancy } from '../../test/vacancyFixtures';

const rankCvs = vi.hoisted(() => vi.fn());
vi.mock('../../api/matching', () => ({ matchingApi: { rankCvs } }));

import { SuggestedCandidatesCard } from './SuggestedCandidatesCard';

const match = (cvId: string, source: CvMatchSource, score: number) => ({
  jobId: 'v-1',
  cvId,
  candidateId: `person-${cvId}`,
  score,
  modelVersion: 'gemini-embedding-001',
  source,
});
const vacancy = makeVacancy({ id: 'v-1', version: 2, status: 'PUBLISHED', autoThreshold: 80, manualThreshold: 70 });

afterEach(cleanup);
beforeEach(() => rankCvs.mockReset());

describe('SuggestedCandidatesCard', () => {
  it('lists talent-pool people closest first, by number, never by an id', async () => {
    rankCvs.mockResolvedValue({
      jobId: 'v-1',
      matches: [match('cv-1', 'APPLICANT', 0.95), match('cv-2', 'TALENT_POOL', 0.88), match('cv-3', 'TALENT_POOL', 0.61)],
    });
    const { container } = render(<SuggestedCandidatesCard vacancy={vacancy} />);

    const rows = await screen.findAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Candidate 1Strong match88 / 100',
      'Candidate 2Low match61 / 100',
    ]);
    expect(container.innerHTML).not.toMatch(/cv-2|person-/);
  });

  it('says when nobody fits yet', async () => {
    rankCvs.mockResolvedValue({ jobId: 'v-1', matches: [match('cv-1', 'BOTH', 0.9)] });
    render(<SuggestedCandidatesCard vacancy={vacancy} />);

    expect(await screen.findByText('No suggestions yet')).toBeInTheDocument();
  });

  it('says when the list could not be loaded, and tries again', async () => {
    rankCvs.mockRejectedValueOnce(new Error('down'));
    rankCvs.mockResolvedValue({ jobId: 'v-1', matches: [match('cv-2', 'TALENT_POOL', 0.75)] });
    render(<SuggestedCandidatesCard vacancy={vacancy} />);

    expect(await screen.findByText("We couldn't load suggestions")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));

    expect(await screen.findByText('Possible match')).toBeInTheDocument();
  });

  it('reads the list again once the vacancy is saved', async () => {
    rankCvs.mockResolvedValue({ jobId: 'v-1', matches: [] });
    const { rerender } = render(<SuggestedCandidatesCard vacancy={vacancy} />);
    await screen.findByText('No suggestions yet');

    rerender(<SuggestedCandidatesCard vacancy={{ ...vacancy, version: 3 }} />);

    expect(rankCvs).toHaveBeenCalledTimes(2);
  });
});
