import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scorecard } from '../../api/types';

/** The scorecard editor against a mocked API: its limits, its checks, and what is (and isn't) sent. */

const boardApi = vi.hoisted(() => ({ scorecard: vi.fn(), saveScorecard: vi.fn() }));
vi.mock('../../api/pipelineBoard', () => ({ pipelineBoardApi: boardApi }));
const { ScorecardDrawer } = await import('./ScorecardDrawer');

function scorecard(names: string[]): Scorecard {
  return {
    stageId: 'tech',
    stageName: 'Technical Interview',
    maxScore: 10,
    criteria: names.map((name, position) => ({ id: `k${position}`, position, name, guidance: null, maxScore: 10 })),
    updatedAt: names.length ? '2026-12-20T09:00:00Z' : null,
  };
}

function renderDrawer() {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <ScorecardDrawer open jobId="job-1" stageId="tech" stageName="Technical Interview" onClose={onClose} onSaved={onSaved} />,
  );
  return { onClose, onSaved };
}

beforeEach(() => {
  vi.clearAllMocks();
  boardApi.scorecard.mockResolvedValue(scorecard([]));
});

afterEach(cleanup);

describe('scorecard editor', () => {
  it('says each criterion is scored out of 10', async () => {
    renderDrawer();
    expect(await screen.findByText(/Each criterion is scored out of 10/)).toBeVisible();
    expect(screen.queryByText(/1 to 5/)).not.toBeInTheDocument();
  });

  it('takes up to 20 criteria', async () => {
    const user = userEvent.setup();
    boardApi.scorecard.mockResolvedValue(scorecard(Array.from({ length: 19 }, (_, i) => `Skill ${i + 1}`)));
    renderDrawer();

    expect(await screen.findByText('19 of 20')).toBeVisible();
    const add = screen.getByRole('button', { name: 'Add criterion' });
    expect(add).toBeEnabled();
    await user.click(add);

    expect(await screen.findByText('20 of 20')).toBeVisible();
    expect(add).toBeDisabled();
  });

  it('shows an error with a retry when the scorecard fails to load, never a blank form', async () => {
    const user = userEvent.setup();
    boardApi.scorecard.mockRejectedValueOnce(new Error('offline'));
    renderDrawer();

    expect(await screen.findByText("We couldn't load this scorecard")).toBeVisible();
    // Saving would replace the scorecard nobody could read, so there is nothing to save.
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save scorecard' })).toBeDisabled();

    boardApi.scorecard.mockResolvedValueOnce(scorecard(['Problem solving']));
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('Name')).toHaveValue('Problem solving');
    expect(screen.queryByText("We couldn't load this scorecard")).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save scorecard' })).toBeEnabled();
    expect(boardApi.saveScorecard).not.toHaveBeenCalled();
  });
});
