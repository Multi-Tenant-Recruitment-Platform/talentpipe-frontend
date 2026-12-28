import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Interview, Scorecard } from '../../api/types';

const listForApplication = vi.fn();
const cancel = vi.fn();
const submitFeedback = vi.fn();
vi.mock('../../api/interviews', () => ({ interviewsApi: { listForApplication, cancel, submitFeedback } }));
const scorecard = vi.fn();
vi.mock('../../api/pipelineBoard', () => ({ pipelineBoardApi: { scorecard } }));

const { InterviewRoundsPanel } = await import('./InterviewRoundsPanel');

const STAGES = [
  { id: 's-int', name: 'Technical interview', type: 'INTERVIEW', position: 2, benchmark: 70 },
  { id: 's-final', name: 'Final interview', type: 'INTERVIEW', position: 3, benchmark: 60 },
];

const SCORECARD: Scorecard = {
  stageId: 's-int',
  stageName: 'Technical interview',
  maxScore: 10,
  updatedAt: '2027-01-01T00:00:00Z',
  criteria: [
    { id: 'c-1', position: 0, name: 'Problem solving', guidance: null, maxScore: 10 },
    { id: 'c-2', position: 1, name: 'Communication', guidance: null, maxScore: 10 },
  ],
};

function interview(overrides: Partial<Interview> = {}): Interview {
  return {
    id: 'i-1',
    applicationId: 'a-1',
    jobId: 'j-1',
    stageId: 's-int',
    roundName: 'Technical interview',
    roundPosition: 2,
    passMark: 75,
    startAt: '2027-02-10T05:00:00Z',
    endAt: '2027-02-10T06:00:00Z',
    date: '2027-02-10',
    time: '10:30:00',
    durationMinutes: 60,
    timeZone: 'Asia/Colombo',
    locationType: 'ONLINE',
    location: 'https://meet.example.com/abc',
    status: 'SCHEDULED',
    createdBy: 'u-1',
    createdByName: 'Ada Lovelace',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
    cancelledAt: null,
    panel: [
      { id: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@acme.test', roleName: 'Interviewer', status: 'ACTIVE' },
      { id: 'u-2', firstName: 'Grace', lastName: 'Hopper', email: 'grace@acme.test', roleName: 'Recruiter', status: 'ACTIVE' },
    ],
    history: [],
    feedback: [],
    feedbackSummary: {
      submittedCount: 0,
      panelCount: 2,
      complete: false,
      averageScore: null,
      passMark: 75,
      outcome: null,
      recordedAt: null,
    },
    myFeedbackSubmitted: false,
    ...overrides,
  };
}

function renderPanel(overrides: Partial<Parameters<typeof InterviewRoundsPanel>[0]> = {}) {
  return render(
    <InterviewRoundsPanel
      applicationId="a-1"
      stages={STAGES}
      currentStageId="s-int"
      aiScore={82}
      canSchedule
      canConduct
      currentUserId="u-1"
      refreshKey={0}
      onSchedule={vi.fn()}
      onChanged={vi.fn()}
      {...overrides}
    />,
  );
}

beforeEach(() => {
  listForApplication.mockResolvedValue([interview()]);
  scorecard.mockResolvedValue(SCORECARD);
  cancel.mockResolvedValue({ ...interview(), status: 'CANCELLED', cancelledAt: '2027-01-02T00:00:00Z' });
  submitFeedback.mockResolvedValue(interview({ myFeedbackSubmitted: true }));
});

afterEach(() => vi.clearAllMocks());

describe('InterviewRoundsPanel', () => {
  it('shows the AI score and every interview round side by side with its booking details', async () => {
    renderPanel();

    expect(screen.getByRole('article', { name: 'AI screening score' })).toHaveTextContent('82 / 100');
    expect(screen.getByRole('article', { name: 'AI screening score' })).toHaveTextContent(/Separate from every interview score/);
    const round = await screen.findByRole('article', { name: 'Technical interview round' });
    expect(within(round).getAllByText('Pass mark 75 / 100').length).toBeGreaterThan(0);
    expect(within(round).getByText(/https:\/\/meet\.example\.com\/abc/)).toBeInTheDocument();
    expect(within(round).getByText('Ada Lovelace, Grace Hopper')).toBeInTheDocument();
    expect(within(round).getByText('Feedback 0 of 2')).toBeInTheDocument();
    expect(within(round).getByRole('button', { name: /Give feedback/ })).toBeInTheDocument();
    expect(within(round).getByRole('button', { name: /Reschedule/ })).toBeInTheDocument();
    expect(within(round).getByRole('button', { name: /Cancel/ })).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Final interview round' })).getByText('No interview scheduled yet.')).toBeInTheDocument();
  });

  it('shows the configured round benchmark before any interview is booked', async () => {
    listForApplication.mockResolvedValue([]);
    renderPanel();

    const round = await screen.findByRole('article', { name: 'Final interview round' });
    expect(within(round).getByText('Pass mark 60 / 100')).toBeInTheDocument();
    expect(within(round).queryByText(/—/)).not.toBeInTheDocument();
  });

  it('omits the pass mark when neither an interview nor a round benchmark supplies one', async () => {
    listForApplication.mockResolvedValue([]);
    renderPanel({ stages: STAGES.map((stage) => ({ ...stage, benchmark: null })) });

    const round = await screen.findByRole('article', { name: 'Final interview round' });
    expect(within(round).queryByText(/Pass mark/)).not.toBeInTheDocument();
  });

  it('hides scheduling and feedback controls from people without the permission or panel seat', async () => {
    renderPanel({ canSchedule: false, canConduct: false, currentUserId: 'u-9' });
    const round = await screen.findByRole('article', { name: 'Technical interview round' });
    expect(screen.queryByRole('button', { name: /Schedule interview/ })).not.toBeInTheDocument();
    expect(within(round).queryByRole('button', { name: /Reschedule/ })).not.toBeInTheDocument();
    expect(within(round).queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument();
    expect(within(round).queryByRole('button', { name: /Give feedback/ })).not.toBeInTheDocument();
  });

  it('renders a completed round result and its panel feedback separately from the AI score', async () => {
    listForApplication.mockResolvedValue([
      interview({
        feedbackSummary: {
          submittedCount: 2,
          panelCount: 2,
          complete: true,
          averageScore: 80,
          passMark: 75,
          outcome: 'PASSED',
          recordedAt: '2027-02-10T07:00:00Z',
        },
        feedback: [
          {
            id: 'f-1',
            interviewerId: 'u-1',
            interviewerName: 'Ada Lovelace',
            recommendation: 'HIRE',
            notes: 'Strong systems thinking.',
            submittedAt: '2027-02-10T06:30:00Z',
            averageScore: 80,
            scores: [
              { criterionId: 'c-1', criterionName: 'Problem solving', position: 0, score: 8 },
              { criterionId: 'c-2', criterionName: 'Communication', position: 1, score: 8 },
            ],
          },
        ],
        myFeedbackSubmitted: true,
      }),
    ]);
    renderPanel();
    const round = await screen.findByRole('article', { name: 'Technical interview round' });
    expect(within(round).getByText('80 / 100')).toBeInTheDocument();
    expect(within(round).getByText('Passed')).toBeInTheDocument();
    expect(within(round).getByText(/Panel feedback \(1\)/)).toBeInTheDocument();
    expect(within(round).getByText(/Ada Lovelace · Hire · 80 \/ 100/)).toBeInTheDocument();
    expect(within(round).getByText('Strong systems thinking.')).toBeInTheDocument();
    expect(within(round).getByText('Your feedback is submitted')).toBeInTheDocument();
    expect(within(round).queryByRole('button', { name: /Give feedback/ })).not.toBeInTheDocument();
  });

  it('validates missing scores before submitting feedback', async () => {
    const user = userEvent.setup();
    renderPanel();
    const round = await screen.findByRole('article', { name: 'Technical interview round' });
    await user.click(await within(round).findByRole('button', { name: /Give feedback/ }));

    expect(await screen.findByText('Interview feedback')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Submit feedback/ }));
    expect(await screen.findByText('Score Problem solving.')).toBeInTheDocument();
    expect(await screen.findByText('Score Communication.')).toBeInTheDocument();
    expect(submitFeedback).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Score for Problem solving'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Score for Communication'), { target: { value: '9' } });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Recommendation' }));
    fireEvent.click(await screen.findByTitle('Hire'));
    await user.type(screen.getByLabelText('Interview notes'), 'Solid candidate');
    await user.click(screen.getByRole('button', { name: /Submit feedback/ }));

    await waitFor(() => expect(submitFeedback).toHaveBeenCalledTimes(1));
    expect(submitFeedback).toHaveBeenCalledWith('i-1', {
      recommendation: 'HIRE',
      notes: 'Solid candidate',
      scores: [
        { criterionId: 'c-1', score: 8 },
        { criterionId: 'c-2', score: 9 },
      ],
    });
  });

  it('confirms cancellation before calling the API', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    renderPanel({ onChanged });
    const round = await screen.findByRole('article', { name: 'Technical interview round' });
    await user.click(within(round).getByRole('button', { name: /Cancel/ }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Cancel this interview?');
    expect(cancel).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancel interview' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('i-1'));
    expect(onChanged).toHaveBeenCalled();
  });
});
