import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Interview, InterviewPanelResponse } from '../../api/types';

const interviewPanels = vi.fn<(id: string) => Promise<InterviewPanelResponse[]>>();
vi.mock('../../api/jobs', () => ({ jobsApi: { interviewPanels } }));
const schedule = vi.fn();
const reschedule = vi.fn();
vi.mock('../../api/interviews', () => ({ interviewsApi: { schedule, reschedule } }));

const { ScheduleInterviewModal } = await import('./ScheduleInterviewModal');

const STAGES = [
  { id: 's-app', name: 'Applied', type: 'POST_APPLICATION', position: 0 },
  { id: 's-screen', name: 'Screening', type: 'SCREENING', position: 1 },
  { id: 's-int', name: 'Technical interview', type: 'INTERVIEW', position: 2 },
  { id: 's-onboard', name: 'Onboard', type: 'ONBOARD', position: 3 },
];

const PANELS: InterviewPanelResponse[] = [
  {
    stageId: 's-int',
    position: 2,
    name: 'Technical interview',
    benchmark: 75,
    interviewerCount: 2,
    interviewers: [
      { id: 'u-1', firstName: 'Ada', lastName: 'Lovelace', email: 'ada@acme.test', roleName: 'Interviewer', status: 'ACTIVE' },
      { id: 'u-2', firstName: 'Grace', lastName: 'Hopper', email: 'grace@acme.test', roleName: 'Recruiter', status: 'ACTIVE' },
    ],
  },
];

const EXISTING: Interview = {
  id: 'i-1',
  applicationId: 'a-1',
  jobId: 'j-1',
  stageId: 's-int',
  roundName: 'Technical interview',
  roundPosition: 2,
  passMark: 75,
  startAt: '2027-01-15T05:00:00Z',
  endAt: '2027-01-15T06:00:00Z',
  date: '2027-01-15',
  time: '10:30:00',
  durationMinutes: 60,
  timeZone: 'Asia/Colombo',
  locationType: 'ONLINE',
  location: 'https://meet.example.com/old',
  status: 'SCHEDULED',
  createdBy: 'u-1',
  createdByName: 'Ada Lovelace',
  createdAt: '2027-01-01T00:00:00Z',
  updatedAt: '2027-01-01T00:00:00Z',
  cancelledAt: null,
  panel: [PANELS[0].interviewers[0]],
  history: [],
  feedback: [],
  feedbackSummary: { submittedCount: 0, panelCount: 1, complete: false, averageScore: null, passMark: 75, outcome: null, recordedAt: null },
  myFeedbackSubmitted: false,
};

beforeEach(() => {
  interviewPanels.mockResolvedValue(PANELS);
  schedule.mockResolvedValue({ ...EXISTING, status: 'SCHEDULED' });
  reschedule.mockResolvedValue({ ...EXISTING, status: 'RESCHEDULED', location: 'https://meet.example.com/new' });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('ScheduleInterviewModal', () => {
  it('validates required fields before calling the API, then schedules with the chosen round, time zone, link and panel', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(
      <ScheduleInterviewModal
        open
        applicationId="a-1"
        jobId="j-1"
        candidateName="Nimal Perera"
        stages={STAGES}
        defaultStageId="s-int"
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    const save = await screen.findByRole('button', { name: 'Schedule interview' });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    expect(await screen.findByText('Enter the meeting link.')).toBeInTheDocument();
    expect(schedule).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Interview date'));
    await user.type(screen.getByLabelText('Interview date'), '2027-02-10');
    await user.clear(screen.getByLabelText('Interview time'));
    await user.type(screen.getByLabelText('Interview time'), '14:30');
    await user.type(screen.getByLabelText('Meeting link'), 'https://meet.example.com/new');
    await user.click(save);

    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(1));
    expect(schedule).toHaveBeenCalledWith(
      'a-1',
      expect.objectContaining({
        stageId: 's-int',
        date: '2027-02-10',
        time: '14:30',
        locationType: 'ONLINE',
        location: 'https://meet.example.com/new',
        durationMinutes: 60,
        panelUserIds: ['u-1', 'u-2'],
      }),
    );
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('reschedules an existing interview with its prefilled details', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(
      <ScheduleInterviewModal
        open
        applicationId="a-1"
        jobId="j-1"
        stages={STAGES}
        interview={EXISTING}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );

    expect(await screen.findByText('Reschedule interview')).toBeInTheDocument();
    const link = await screen.findByLabelText('Meeting link');
    expect(link).toHaveValue('https://meet.example.com/old');
    await user.clear(link);
    await user.type(link, 'https://meet.example.com/new');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(reschedule).toHaveBeenCalledTimes(1));
    expect(reschedule).toHaveBeenCalledWith(
      'i-1',
      expect.objectContaining({
        date: '2027-01-15',
        time: '10:30',
        timeZone: 'Asia/Colombo',
        location: 'https://meet.example.com/new',
        panelUserIds: ['u-1'],
      }),
    );
    expect(schedule).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows the server error and stays open when the booking is refused', async () => {
    const user = userEvent.setup();
    schedule.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 409, data: { message: 'Ada Lovelace is already booked for another interview at that time.' } },
    });
    const onClose = vi.fn();
    render(
      <ScheduleInterviewModal
        open
        applicationId="a-1"
        jobId="j-1"
        stages={STAGES}
        defaultStageId="s-int"
        onClose={onClose}
      />,
    );
    const save = await screen.findByRole('button', { name: 'Schedule interview' });
    await waitFor(() => expect(save).toBeEnabled());
    await user.type(await screen.findByLabelText('Meeting link'), 'https://meet.example.com/new');
    await user.click(save);
    expect(await screen.findByText(/already booked for another interview/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
