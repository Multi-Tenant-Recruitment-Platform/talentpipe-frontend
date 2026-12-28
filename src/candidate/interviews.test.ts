import { describe, expect, it, vi } from 'vitest';
import type { CandidateInterview } from '../api/types';
import {
  downloadInterviewIcs,
  formatInterviewWhen,
  groupCandidateInterviews,
  interviewIcs,
  locationKindLabel,
} from './interviews';

function interview(overrides: Partial<CandidateInterview> = {}): CandidateInterview {
  return {
    id: 'i-1',
    applicationId: 'a-1',
    jobId: 'j-1',
    jobTitle: 'Backend Engineer',
    stageId: 's-1',
    roundName: 'Technical interview',
    roundPosition: 2,
    startAt: '2027-01-15T05:00:00Z',
    endAt: '2027-01-15T06:00:00Z',
    date: '2027-01-15',
    time: '10:30:00',
    durationMinutes: 60,
    timeZone: 'Asia/Colombo',
    locationType: 'ONLINE',
    location: 'https://meet.example.com/abc',
    status: 'SCHEDULED',
    updatedAt: '2027-01-01T10:00:00Z',
    panel: [{ id: 'u-1', name: 'Ada Lovelace' }],
    ...overrides,
  };
}

describe('groupCandidateInterviews', () => {
  it('splits upcoming and past, keeps cancelled on the past list, and sorts both', () => {
    const now = Date.parse('2027-01-10T00:00:00Z');
    const groups = groupCandidateInterviews(
      [
        interview({ id: 'later', startAt: '2027-02-01T05:00:00Z', endAt: '2027-02-01T06:00:00Z' }),
        interview({ id: 'sooner', startAt: '2027-01-12T05:00:00Z', endAt: '2027-01-12T06:00:00Z' }),
        interview({ id: 'past', startAt: '2027-01-01T05:00:00Z', endAt: '2027-01-01T06:00:00Z' }),
        interview({
          id: 'cancelled',
          startAt: '2027-03-01T05:00:00Z',
          endAt: '2027-03-01T06:00:00Z',
          status: 'CANCELLED',
        }),
      ],
      now,
    );
    expect(groups.upcoming.map((item) => item.id)).toEqual(['sooner', 'later']);
    expect(groups.past.map((item) => item.id)).toEqual(['cancelled', 'past']);
  });
});

describe('interviewIcs', () => {
  it('builds a valid UTC calendar file with escaped text, location and meeting URL', () => {
    const now = new Date('2027-01-02T03:04:05Z');
    const ics = interviewIcs(
      interview({ jobTitle: 'Engineer, Platform; Lead', panel: [{ id: 'u-1', name: 'Ada Lovelace' }, { id: 'u-2', name: 'Bob Smith' }] }),
      now,
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//TalentPipe//Interviews//EN\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('UID:interview-i-1@talentpipe');
    expect(ics).toContain('DTSTAMP:20270102T030405Z');
    expect(ics).toContain('DTSTART:20270115T050000Z');
    expect(ics).toContain('DTEND:20270115T060000Z');
    expect(ics).toContain('SUMMARY:Interview: Engineer\\, Platform\\; Lead - Technical interview');
    expect(ics).toContain('LOCATION:https://meet.example.com/abc');
    expect(ics).toContain('URL:https://meet.example.com/abc');
    expect(ics).toContain('DESCRIPTION:Technical interview with Ada Lovelace\\, Bob Smith. Online.');
    expect(ics).toContain('END:VEVENT\r\nEND:VCALENDAR\r\n');
  });

  it('names the candidate, as given, in an interviewer’s calendar', () => {
    const ics = interviewIcs({ ...interview(), panel: undefined, candidateName: 'Applicant #3' });
    expect(ics).toContain('SUMMARY:Interview: Applicant #3 - Backend Engineer - Technical interview');
    expect(ics).toContain('DESCRIPTION:Technical interview with Applicant #3. Online.');
  });

  it('describes in-person places without a meeting URL', () => {
    const ics = interviewIcs(
      interview({ locationType: 'IN_PERSON', location: 'Colombo office, floor 3' }),
      new Date('2027-01-02T03:04:05Z'),
    );
    expect(ics).toContain('LOCATION:Colombo office\\, floor 3');
    expect(ics).not.toContain('\r\nURL:');
  });
});

describe('formatting helpers', () => {
  it('marks the location kind and handles an invalid timestamp gracefully', () => {
    expect(locationKindLabel('ONLINE')).toBe('Online');
    expect(locationKindLabel('IN_PERSON')).toBe('In person');
    expect(formatInterviewWhen('not-a-date', '2027-01-15T06:00:00Z')).toBe('—');
    expect(formatInterviewWhen('2027-01-15T05:00:00Z', '2027-01-15T06:00:00Z')).toMatch(/2027/);
  });
});

describe('downloadInterviewIcs', () => {
  it('downloads an .ics file and cleans up the object URL', () => {
    const createObjectURL = vi.fn(() => 'blob:calendar');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    downloadInterviewIcs(interview());
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toContain('text/calendar');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:calendar');
    click.mockRestore();
  });
});
