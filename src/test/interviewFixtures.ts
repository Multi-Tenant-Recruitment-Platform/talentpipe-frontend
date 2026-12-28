import type { InterviewerInterview } from '../api/types';

/** One interview from GET /interviews/mine; override whatever the test cares about. */
export function makeInterviewerInterview(overrides: Partial<InterviewerInterview> = {}): InterviewerInterview {
  return {
    id: 'i-1',
    applicationId: 'a-1',
    jobId: 'j-1',
    jobTitle: 'Backend Engineer',
    candidateName: 'Nimali Perera',
    stageId: 's-tech',
    roundName: 'Technical interview',
    roundPosition: 2,
    passMark: 70,
    startAt: '2027-02-10T05:00:00Z',
    endAt: '2027-02-10T06:00:00Z',
    date: '2027-02-10',
    time: '10:30:00',
    durationMinutes: 60,
    timeZone: 'Asia/Colombo',
    locationType: 'ONLINE',
    location: 'https://meet.example.com/abc',
    status: 'SCHEDULED',
    feedbackSubmitted: false,
    feedbackComplete: false,
    resultOutcome: null,
    ...overrides,
  };
}

/** The interview's start and end as minutes from a moment. */
export function at(now: number, startMinutes: number, endMinutes = startMinutes + 60) {
  return {
    startAt: new Date(now + startMinutes * 60_000).toISOString(),
    endAt: new Date(now + endMinutes * 60_000).toISOString(),
  };
}
