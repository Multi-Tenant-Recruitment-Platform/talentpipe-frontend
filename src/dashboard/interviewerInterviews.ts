import type { InterviewerInterview, ScorecardSummary } from '../api/types';

/**
 * Rules for the interviewer's own page: which interviews still need something
 * from them, when feedback may be given, and how a round is named. Plain
 * functions, so the components hold markup and state only.
 */

export interface InterviewerGroups {
  /** Over, and still waiting for my feedback; the longest waiting first. */
  owed: InterviewerInterview[];
  /** Not over yet, the soonest first. Cancelled ones stay until their time has passed. */
  upcoming: InterviewerInterview[];
  /** My feedback is in; the latest first. */
  completed: InterviewerInterview[];
}

const startOf = (interview: InterviewerInterview) => Date.parse(interview.startAt);
const endOf = (interview: InterviewerInterview) => Date.parse(interview.endAt);

/**
 * Sorts my interviews into what I owe, what is coming and what is done. An
 * interview belongs to one group at most: a cancelled one whose time has
 * passed, or one whose result was recorded without me, needs nothing and is
 * left out.
 */
export function groupInterviewerInterviews(
  interviews: readonly InterviewerInterview[],
  now: number,
): InterviewerGroups {
  const groups: InterviewerGroups = { owed: [], upcoming: [], completed: [] };
  for (const interview of interviews) {
    if (interview.feedbackSubmitted) groups.completed.push(interview);
    else if (endOf(interview) > now) groups.upcoming.push(interview);
    else if (interview.status !== 'CANCELLED' && interview.resultOutcome === null) groups.owed.push(interview);
  }
  groups.owed.sort((a, b) => endOf(a) - endOf(b));
  groups.upcoming.sort((a, b) => startOf(a) - startOf(b));
  groups.completed.sort((a, b) => startOf(b) - startOf(a));
  return groups;
}

/** How many of these interviews will really happen. */
export function countActive(interviews: readonly InterviewerInterview[]): number {
  return interviews.filter((interview) => interview.status !== 'CANCELLED').length;
}

function dayStart(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Today", "Tomorrow" or the date, in the reader's own time zone. One already under way is today's. */
function dayLabel(time: number, now: number): string {
  // Rounded, because a day is 23 or 25 hours long when the clocks change.
  const days = Math.round((dayStart(time) - dayStart(now)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return new Date(time).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Upcoming interviews under the day they start on, keeping their order. */
export function groupByDay(
  interviews: readonly InterviewerInterview[],
  now: number,
): { label: string; interviews: InterviewerInterview[] }[] {
  const days: { label: string; interviews: InterviewerInterview[] }[] = [];
  for (const interview of interviews) {
    const label = dayLabel(startOf(interview), now);
    const last = days[days.length - 1];
    if (last?.label === label) last.interviews.push(interview);
    else days.push({ label, interviews: [interview] });
  }
  return days;
}

export function isInProgress(interview: InterviewerInterview, now: number): boolean {
  return interview.status !== 'CANCELLED' && startOf(interview) <= now && now < endOf(interview);
}

/** Why the feedback form can't open for an interview, or null when it can. */
export function feedbackBlocker(
  interview: InterviewerInterview | undefined,
  now: number,
): { title: string; description: string } | null {
  if (!interview) {
    return {
      title: "This interview isn't on your list",
      description: 'You may no longer be on its panel, or the link may be wrong.',
    };
  }
  if (interview.feedbackSubmitted) {
    return {
      title: "You've already sent your feedback",
      description: 'Feedback is sent once and cannot be changed.',
    };
  }
  if (interview.status === 'CANCELLED') {
    return { title: 'This interview was cancelled', description: 'It no longer needs feedback.' };
  }
  if (interview.resultOutcome !== null) {
    return { title: 'This interview already has its result', description: 'It no longer needs feedback.' };
  }
  if (startOf(interview) > now) {
    return {
      title: "This interview hasn't started yet",
      description: 'You can give feedback from the time it starts.',
    };
  }
  return null;
}

/** Whether I can give feedback now: from the start on, so I can score while we talk. */
export function canGiveFeedback(interview: InterviewerInterview, now: number): boolean {
  return feedbackBlocker(interview, now) === null;
}

/**
 * "Round 2 of 3" within the job's own pipeline. Null when the job has a single
 * round, or its rounds aren't known: the round's name is then enough.
 */
export function roundOrdinal(
  interview: Pick<InterviewerInterview, 'stageId'>,
  rounds: readonly ScorecardSummary[] | undefined,
): string | null {
  if (!rounds || rounds.length < 2) return null;
  const index = [...rounds]
    .sort((a, b) => a.position - b.position)
    .findIndex((round) => round.stageId === interview.stageId);
  return index < 0 ? null : `Round ${index + 1} of ${rounds.length}`;
}

/** The meeting link, only when it is one a browser may safely open. */
export function joinLink(interview: Pick<InterviewerInterview, 'locationType' | 'location'>): string | null {
  return interview.locationType === 'ONLINE' && /^https?:\/\//i.test(interview.location) ? interview.location : null;
}

/** The jobs these interviews are for, by title. */
export function jobsOf(interviews: readonly InterviewerInterview[]): { id: string; title: string }[] {
  const titles = new Map(interviews.map((interview) => [interview.jobId, interview.jobTitle]));
  return [...titles]
    .map(([id, title]) => ({ id, title }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export const MY_INTERVIEWS_PATH = '/dashboard/interviews';

/** The address of an interview's feedback form, opened over the list. */
export function interviewFeedbackPath(interviewId: string, search = ''): string {
  return `${MY_INTERVIEWS_PATH}/${encodeURIComponent(interviewId)}/feedback${search}`;
}
