import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Scorecard } from '../../api/types';

/**
 * The one scorecard editor the job page and the pipeline board share: what it
 * starts from, the rules it holds a scorecard to before saving, how a save and
 * a cancel go, and how a refusal from the server is shown.
 */

const scorecards = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), save: vi.fn() }));
vi.mock('../../api/scorecards', () => ({ scorecardsApi: scorecards }));
const { ScorecardEditor } = await import('./ScorecardEditor');

function scorecard(names: string[]): Scorecard {
  return {
    stageId: 'tech',
    stageName: 'Technical interview',
    maxScore: 10,
    criteria: names.map((name, position) => ({ id: `c${position}`, position, name, guidance: null, maxScore: 10 })),
    updatedAt: names.length > 0 ? '2026-12-20T09:00:00Z' : null,
  };
}

function axiosError(status: number, data: object = {}) {
  return new AxiosError('failed', String(status), undefined, undefined, { status, data } as AxiosResponse);
}

const onClose = vi.fn();
const onSaved = vi.fn();

async function renderEditor(existing: string[] = []) {
  scorecards.get.mockResolvedValue(scorecard(existing));
  render(
    <ScorecardEditor open jobId="job-1" stageId="tech" stageName="Technical interview" onClose={onClose} onSaved={onSaved} />,
  );
  await screen.findByRole('list', { name: 'Criteria' });
}

const nameInputs = () => screen.getAllByLabelText(/^Criterion \d+ name$/) as HTMLInputElement[];

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(cleanup);

describe('starting point', () => {
  it('opens a new scorecard with one empty criterion that cannot be removed', async () => {
    await renderEditor();

    expect(scorecards.get).toHaveBeenCalledWith('job-1', 'tech', expect.any(AbortSignal));
    expect(screen.getByText('Technical interview')).toBeVisible();
    expect(screen.getByText(/Each criterion is scored out of 10/)).toBeVisible();
    expect(nameInputs()).toHaveLength(1);
    expect(nameInputs()[0]).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Remove criterion 1' })).toBeDisabled();
    expect(screen.getByText('1 of 20')).toBeVisible();
  });

  it('opens an existing scorecard with its criteria in order', async () => {
    await renderEditor(['Problem solving', 'Communication']);

    expect(nameInputs().map((input) => input.value)).toEqual(['Problem solving', 'Communication']);
    expect(screen.getByText('Criterion 1 · out of 10')).toBeVisible();
  });

  it('offers a retry instead of an empty form when the scorecard cannot be read', async () => {
    const user = userEvent.setup();
    scorecards.get.mockRejectedValueOnce(axiosError(500, { message: 'Server down' }));
    scorecards.get.mockResolvedValueOnce(scorecard(['Teamwork']));
    render(<ScorecardEditor open jobId="job-1" stageId="tech" stageName="Technical interview" onClose={onClose} onSaved={onSaved} />);

    expect(await screen.findByText("We couldn't load this scorecard")).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Criteria' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save scorecard' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await screen.findByRole('list', { name: 'Criteria' });
    expect(nameInputs()[0]).toHaveValue('Teamwork');
  });
});

describe('rules before saving', () => {
  it('refuses an empty scorecard: a criterion needs a name', async () => {
    const user = userEvent.setup();
    await renderEditor();

    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    expect(await screen.findByText('Give this criterion a name.')).toBeVisible();
    expect(scorecards.save).not.toHaveBeenCalled();
  });

  it('refuses a repeated name, ignoring case and spaces, and marks the repeat', async () => {
    const user = userEvent.setup();
    await renderEditor(['Communication']);

    await user.click(screen.getByRole('button', { name: 'Add criterion' }));
    await user.type(nameInputs()[1], ' communication ');
    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    expect(await screen.findByText('Each criterion needs a different name.')).toBeVisible();
    expect(scorecards.save).not.toHaveBeenCalled();

    // Fixing it clears the error.
    await user.clear(nameInputs()[1]);
    await user.type(nameInputs()[1], 'Teamwork');
    await waitFor(() => expect(screen.queryByText('Each criterion needs a different name.')).not.toBeInTheDocument());
  });

  it('stops adding at 20 criteria', async () => {
    const twenty = Array.from({ length: 20 }, (_, index) => `Criterion ${index + 1}`);
    await renderEditor(twenty);

    expect(screen.getByText('20 of 20')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add criterion' })).toBeDisabled();
  });
});

describe('saving and cancelling', () => {
  it('saves the criteria trimmed, in the order shown after reordering and removing', async () => {
    const user = userEvent.setup();
    const saved = scorecard(['Communication', 'Problem solving']);
    await renderEditor(['Problem solving', 'Communication', 'Typing speed']);
    scorecards.save.mockResolvedValue(saved);

    await user.click(screen.getByRole('button', { name: 'Remove criterion 3' }));
    await user.click(screen.getByRole('button', { name: 'Move criterion 2 up' }));
    await user.type(within(screen.getByRole('list', { name: 'Criteria' })).getAllByRole('textbox')[1], '  How they explain it ');
    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    await waitFor(() =>
      expect(scorecards.save).toHaveBeenCalledWith('job-1', 'tech', [
        { name: 'Communication', guidance: 'How they explain it' },
        { name: 'Problem solving' },
      ]),
    );
    expect(onSaved).toHaveBeenCalledWith(saved);
  });

  it('cancels without saving anything', async () => {
    const user = userEvent.setup();
    await renderEditor(['Problem solving']);

    await user.type(nameInputs()[0], ' and more');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalled();
    expect(scorecards.save).not.toHaveBeenCalled();
  });

  it('shows a refusal about one criterion on that criterion', async () => {
    const user = userEvent.setup();
    await renderEditor(['Teamwork', 'Ownership']);
    scorecards.save.mockRejectedValue(
      axiosError(400, {
        code: 'VALIDATION_FAILED',
        message: 'criteria[1].name: Each criterion needs a different name.',
        fieldErrors: [{ field: 'criteria[1].name', message: 'Each criterion needs a different name.' }],
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    expect(await screen.findByText('Each criterion needs a different name.')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('shows any other refusal above the form', async () => {
    const user = userEvent.setup();
    await renderEditor(['Teamwork']);
    scorecards.save.mockRejectedValue(
      axiosError(422, { code: 'BUSINESS_RULE', message: 'This vacancy is archived, so its scorecards can no longer be changed.' }),
    );

    await user.click(screen.getByRole('button', { name: 'Save scorecard' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This vacancy is archived, so its scorecards can no longer be changed.',
    );
    expect(onSaved).not.toHaveBeenCalled();
  });
});
