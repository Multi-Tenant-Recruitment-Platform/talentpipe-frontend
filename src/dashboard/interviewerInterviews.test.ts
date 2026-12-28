import { describe, expect, it } from 'vitest';
import type { InterviewerInterview, ScorecardSummary } from '../api/types';
import { at, makeInterviewerInterview as make } from '../test/interviewFixtures';
import {
  canGiveFeedback,
  countActive,
  feedbackBlocker,
  groupByDay,
  groupInterviewerInterviews,
  interviewFeedbackPath,
  isInProgress,
  jobsOf,
  joinLink,
  roundOrdinal,
} from './interviewerInterviews';

// Noon, local time, so a few hours either way stay on the same day.
const NOW = new Date(2027, 1, 10, 12, 0).getTime();
const DAY = 24 * 60;
const ids = (interviews: InterviewerInterview[]) => interviews.map((interview) => interview.id);

describe('groupInterviewerInterviews', () => {
  it('puts the longest-waiting feedback first, the soonest interview first and the latest completed first', () => {
    const groups = groupInterviewerInterviews(
      [
        make({ id: 'owed-new', ...at(NOW, -120) }),
        make({ id: 'later', ...at(NOW, 300) }),
        make({ id: 'done-old', feedbackSubmitted: true, ...at(NOW, -3 * DAY) }),
        make({ id: 'owed-old', ...at(NOW, -2 * DAY) }),
        make({ id: 'soon', ...at(NOW, 30) }),
        make({ id: 'done-new', feedbackSubmitted: true, ...at(NOW, -DAY) }),
      ],
      NOW,
    );
    expect(ids(groups.owed)).toEqual(['owed-old', 'owed-new']);
    expect(ids(groups.upcoming)).toEqual(['soon', 'later']);
    expect(ids(groups.completed)).toEqual(['done-new', 'done-old']);
  });

  it('owes feedback from the moment an interview ends, not before', () => {
    const ending = make(at(NOW, -60, 0));
    expect(groupInterviewerInterviews([ending], NOW - 1).upcoming).toHaveLength(1);
    expect(groupInterviewerInterviews([ending], NOW).owed).toHaveLength(1);
  });

  it('keeps each round of one candidate as its own interview', () => {
    const groups = groupInterviewerInterviews(
      [
        make({ id: 'round-1', stageId: 's-tech', feedbackSubmitted: true, ...at(NOW, -DAY) }),
        make({ id: 'round-2', stageId: 's-final', ...at(NOW, DAY) }),
      ],
      NOW,
    );
    expect(ids(groups.completed)).toEqual(['round-1']);
    expect(ids(groups.upcoming)).toEqual(['round-2']);
  });

  it('shows a cancelled interview until its time passes, never as owed or counted', () => {
    const cancelled = make({ status: 'CANCELLED', ...at(NOW, 60) });
    const before = groupInterviewerInterviews([cancelled], NOW);
    expect(before.upcoming).toHaveLength(1);
    expect(countActive(before.upcoming)).toBe(0);

    const after = groupInterviewerInterviews([cancelled], NOW + DAY * 60_000);
    expect([...after.owed, ...after.upcoming, ...after.completed]).toEqual([]);
  });

  it('owes nothing once the result is recorded', () => {
    const closed = make({ resultOutcome: 'PASSED', ...at(NOW, -DAY) });
    expect(groupInterviewerInterviews([closed], NOW).owed).toEqual([]);
  });
});

describe('groupByDay', () => {
  it('names today and tomorrow, and starts a new group for each other day', () => {
    const days = groupByDay(
      [
        make({ id: 'running', ...at(NOW, -30) }),
        make({ id: 'today', ...at(NOW, 60) }),
        make({ id: 'tomorrow', ...at(NOW, DAY) }),
        make({ id: 'later', ...at(NOW, 3 * DAY) }),
      ],
      NOW,
    );
    expect(days.map((day) => ids(day.interviews))).toEqual([['running', 'today'], ['tomorrow'], ['later']]);
    expect(days.slice(0, 2).map((day) => day.label)).toEqual(['Today', 'Tomorrow']);
    expect(days[2].label).toContain('13');
  });
});

describe('giving feedback', () => {
  it('opens when the interview starts', () => {
    const interview = make(at(NOW, 0));
    expect(canGiveFeedback(interview, NOW - 1)).toBe(false);
    expect(canGiveFeedback(interview, NOW)).toBe(true);
    expect(isInProgress(interview, NOW)).toBe(true);
  });

  it.each([
    ['one not on my list', undefined, /isn't on your list/],
    ['one already answered', make({ feedbackSubmitted: true, ...at(NOW, -120) }), /already sent/],
    ['a cancelled one', make({ status: 'CANCELLED', ...at(NOW, -120) }), /was cancelled/],
    ['one with its result', make({ resultOutcome: 'PASSED', ...at(NOW, -120) }), /already has its result/],
    ['one not started', make(at(NOW, 60)), /hasn't started/],
  ])('says why it is closed for %s', (_, interview, title) => {
    expect(feedbackBlocker(interview, NOW)?.title).toMatch(title);
  });
});

describe('roundOrdinal', () => {
  const round = (stageId: string, position: number): ScorecardSummary => ({
    stageId,
    stageName: stageId,
    position,
    defined: true,
    criterionCount: 3,
  });

  it('counts interview rounds only, in pipeline order, however many the job has', () => {
    const three = [round('s-final', 6), round('s-tech', 2), round('s-hr', 4)];
    expect(roundOrdinal({ stageId: 's-tech' }, three)).toBe('Round 1 of 3');
    expect(roundOrdinal({ stageId: 's-final' }, three)).toBe('Round 3 of 3');
    expect(roundOrdinal({ stageId: 's-hr' }, three.slice(1))).toBe('Round 2 of 2');
  });

  it('says nothing for a single round, unknown rounds, or a round it does not find', () => {
    expect(roundOrdinal({ stageId: 's-tech' }, [round('s-tech', 2)])).toBeNull();
    expect(roundOrdinal({ stageId: 's-tech' }, undefined)).toBeNull();
    expect(roundOrdinal({ stageId: 'gone' }, [round('s-tech', 2), round('s-hr', 4)])).toBeNull();
  });
});

describe('links and jobs', () => {
  it('offers only web links to join', () => {
    expect(joinLink(make())).toBe('https://meet.example.com/abc');
    expect(joinLink(make({ location: 'javascript:alert(1)' }))).toBeNull();
    expect(joinLink(make({ locationType: 'IN_PERSON', location: 'https://maps.example.com' }))).toBeNull();
  });

  it('keeps the list’s filters in the feedback address', () => {
    expect(interviewFeedbackPath('i-1', '?job=j-1')).toBe('/dashboard/interviews/i-1/feedback?job=j-1');
  });

  it('lists each job once, by title', () => {
    expect(
      jobsOf([make(), make({ id: 'i-2' }), make({ id: 'i-3', jobId: 'j-2', jobTitle: 'Accountant' })]),
    ).toEqual([
      { id: 'j-2', title: 'Accountant' },
      { id: 'j-1', title: 'Backend Engineer' },
    ]);
  });
});
