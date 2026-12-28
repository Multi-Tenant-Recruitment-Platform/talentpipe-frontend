import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axiosError } from '../../test/http';
import type { ApplicantHistoryEntry, ApplicationEventType, HistoryOrigin } from '../../api/types';

vi.mock('../../api/applicants', () => ({ applicantsApi: historyApi }));
const historyApi = vi.hoisted(() => ({ history: vi.fn() }));
const { StageHistoryPanel } = await import('./StageHistoryPanel');

function entry(
  type: ApplicationEventType,
  over: Partial<ApplicantHistoryEntry> = {},
): ApplicantHistoryEntry {
  return {
    type,
    at: '2026-12-01T10:00:00Z',
    fromStage: null,
    toStage: null,
    fromReviewStatus: null,
    toReviewStatus: null,
    actorName: null,
    reason: null,
    score: null,
    ...over,
  };
}

const HISTORY: ApplicantHistoryEntry[] = [
  entry('SUBMITTED', { toStage: 'Applied', origin: 'SYSTEM' as HistoryOrigin }),
  entry('AI_SCREENED', {
    at: '2026-12-01T10:05:00Z',
    fromStage: 'Applied',
    toStage: 'Screening',
    score: 80,
    origin: 'AUTOMATIC',
  }),
  entry('STAGE_CHANGED', {
    at: '2026-12-02T11:00:00Z',
    fromStage: 'Screening',
    toStage: 'Technical interview',
    actorName: 'Ada Lovelace',
    origin: 'MANUAL',
    reason: 'Strong CV',
  }),
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('StageHistoryPanel', () => {
  it('loads its own history, showing every line in time order with origin, actor and when', async () => {
    let resolveHistory: (value: ApplicantHistoryEntry[]) => void = () => undefined;
    historyApi.history.mockReturnValue(new Promise<ApplicantHistoryEntry[]>((resolve) => {
      resolveHistory = resolve;
    }));

    render(<StageHistoryPanel applicationId="app-1" />);
    expect(screen.getByText('Loading the stage history…')).toBeInTheDocument();
    expect(historyApi.history).toHaveBeenCalledWith('app-1', expect.any(AbortSignal));

    await act(async () => resolveHistory(HISTORY));
    expect(await screen.findByText(/Moved stage/)).toBeInTheDocument();
    expect(screen.getAllByText(/^(Applied|Screened by AI|Moved stage)$/).map((node) => node.firstChild?.textContent))
      .toEqual(['Moved stage', 'Screened by AI', 'Applied']);
    expect(screen.getByText(/· Manual/)).toBeInTheDocument();
    expect(screen.getByText(/· Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText(/· Automatic/)).toBeInTheDocument();
    expect(screen.getByText(/· System/)).toBeInTheDocument();
    expect(screen.getByText('Scored 80 / 100')).toBeInTheDocument();
    expect(screen.getByText('Now in Technical interview')).toBeInTheDocument();
    expect(screen.getByText(/Strong CV/)).toBeInTheDocument();
    expect(document.querySelectorAll('time')).toHaveLength(3);
    expect(screen.getByText('3 entries')).toBeInTheDocument();
  });

  it('shows an empty state when the application has no history yet', async () => {
    historyApi.history.mockResolvedValue([]);
    render(<StageHistoryPanel applicationId="app-1" />);
    expect(await screen.findByText('No history yet')).toBeInTheDocument();
  });

  it('shows an error with retry, and recovers when the retry succeeds', async () => {
    historyApi.history.mockRejectedValueOnce({ ...axiosError(500, 'boom'), isAxiosError: true });
    const user = userEvent.setup();
    render(<StageHistoryPanel applicationId="app-1" />);

    expect(await screen.findByText("We couldn't load the stage history")).toBeInTheDocument();
    historyApi.history.mockResolvedValueOnce(HISTORY);
    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/Moved stage/)).toBeInTheDocument();
    expect(historyApi.history).toHaveBeenCalledTimes(2);
  });

  it('uses history it was already given without fetching, including an empty list', () => {
    const { rerender } = render(<StageHistoryPanel applicationId="app-1" initialHistory={HISTORY} />);
    expect(historyApi.history).not.toHaveBeenCalled();
    expect(screen.getByText(/Moved stage/)).toBeInTheDocument();

    rerender(<StageHistoryPanel applicationId="app-1" initialHistory={[]} />);
    expect(screen.getByText('No history yet')).toBeInTheDocument();
  });

  it('infers System, Automatic and Manual for older answers without origin', async () => {
    const legacy: ApplicantHistoryEntry[] = [
      entry('SUBMITTED'),
      entry('AI_SCREENED', { score: 50 }),
      entry('STAGE_CHANGED', { actorName: 'Nimal Perera' }),
    ];
    historyApi.history.mockResolvedValue(legacy);
    render(<StageHistoryPanel applicationId="app-1" />);
    expect(await screen.findByText(/· System/)).toBeInTheDocument();
    expect(screen.getByText(/· Automatic/)).toBeInTheDocument();
    expect(screen.getByText(/· Manual/)).toBeInTheDocument();
    expect(screen.getByText(/· Nimal Perera/)).toBeInTheDocument();
  });
});
