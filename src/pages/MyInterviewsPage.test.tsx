import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CandidateInterview } from '../api/types';

const mineForCandidate = vi.fn<(signal?: AbortSignal) => Promise<CandidateInterview[]>>();
vi.mock('../api/interviews', () => ({ interviewsApi: { mineForCandidate } }));

const { MyInterviewsPage } = await import('./MyInterviewsPage');

function interview(overrides: Partial<CandidateInterview> = {}): CandidateInterview {
  return {
    id: 'i-1',
    applicationId: 'a-1',
    jobId: 'j-1',
    jobTitle: 'Backend Engineer',
    stageId: 's-1',
    roundName: 'Technical interview',
    roundPosition: 2,
    startAt: '2099-01-15T05:00:00Z',
    endAt: '2099-01-15T06:00:00Z',
    date: '2099-01-15',
    time: '10:30:00',
    durationMinutes: 60,
    timeZone: 'Asia/Colombo',
    locationType: 'ONLINE',
    location: 'https://meet.example.com/abc',
    status: 'SCHEDULED',
    updatedAt: '2099-01-01T10:00:00Z',
    panel: [{ id: 'u-1', name: 'Ada Lovelace' }],
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MyInterviewsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mineForCandidate.mockResolvedValue([interview()]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('MyInterviewsPage', () => {
  it('brings the interview a notification points at into view, even one booked since the page was opened', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Link to="/?interview=new">the notification</Link>
        <MyInterviewsPage />
      </MemoryRouter>,
    );
    expect(await screen.findAllByTestId('interview-card')).toHaveLength(1);
    mineForCandidate.mockResolvedValue([interview(), interview({ id: 'new', jobTitle: 'Data Engineer' })]);

    await user.click(screen.getByRole('link', { name: 'the notification' }));

    const card = (await screen.findByRole('heading', { name: 'Data Engineer' })).closest('li')!;
    await waitFor(() => expect(card).toHaveFocus());
    expect(card).toHaveAttribute('aria-current', 'true');
  });

  it('lists upcoming and past interviews with their details and status', async () => {
    mineForCandidate.mockResolvedValue([
      interview({ id: 'upcoming', jobTitle: 'Backend Engineer' }),
      interview({
        id: 'rescheduled',
        jobTitle: 'Data Engineer',
        status: 'RESCHEDULED',
        startAt: '2099-02-01T05:00:00Z',
        endAt: '2099-02-01T06:00:00Z',
        locationType: 'IN_PERSON',
        location: 'Colombo office',
      }),
      interview({
        id: 'past',
        jobTitle: 'Old Role',
        startAt: '2000-01-01T05:00:00Z',
        endAt: '2000-01-01T06:00:00Z',
        status: 'CANCELLED',
      }),
    ]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Upcoming interviews (2)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Past interviews (1)' })).toBeInTheDocument();
    const cards = screen.getAllByTestId('interview-card');
    expect(cards).toHaveLength(3);
    const upcoming = screen.getByRole('heading', { name: 'Backend Engineer' }).closest('li')!;
    expect(within(upcoming).getByText('Technical interview')).toBeInTheDocument();
    expect(within(upcoming).getByRole('link', { name: 'https://meet.example.com/abc' })).toBeInTheDocument();
    expect(within(upcoming).getByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(within(upcoming).getByRole('button', { name: /Add to calendar/ })).toBeInTheDocument();

    const rescheduled = screen.getByRole('heading', { name: 'Data Engineer' }).closest('li')!;
    expect(within(rescheduled).getByText('Rescheduled')).toBeInTheDocument();
    expect(within(rescheduled).getByText('Colombo office')).toBeInTheDocument();
    expect(within(rescheduled).getAllByText('In person').length).toBeGreaterThan(0);

    const past = screen.getByRole('heading', { name: 'Old Role' }).closest('li')!;
    expect(within(past).getByText('Cancelled')).toBeInTheDocument();
    expect(within(past).queryByRole('button', { name: /Add to calendar/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Interview scores and interviewer notes are private/)).toBeInTheDocument();
  });

  it('downloads an ics file from Add to calendar', async () => {
    const createObjectURL = vi.fn(() => 'blob:interview');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Backend Engineer' });
    await user.click(screen.getByRole('button', { name: /Add to calendar/ }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:interview');
  });

  it('shows a clear message when there are no interviews yet', async () => {
    mineForCandidate.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('No interviews yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Browse jobs/ })).toBeInTheDocument();
  });

  it('offers a retry when interviews cannot be loaded', async () => {
    const user = userEvent.setup();
    mineForCandidate.mockRejectedValueOnce(new Error('offline'));
    renderPage();
    expect(await screen.findByText("Couldn't load your interviews")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Backend Engineer' })).toBeInTheDocument();
  });
});
