import type { CandidateInterview, InterviewLocationType, InterviewStatus } from '../api/types';

/**
 * Candidate-facing interview helpers: grouping into upcoming/past, readable
 * local date-times, and the standard iCalendar file Google and Outlook open.
 */

export interface CandidateInterviewGroups {
  upcoming: CandidateInterview[];
  past: CandidateInterview[];
}

/** Cancelled interviews and ones that have finished belong to "Past"; the rest are upcoming. */
export function groupCandidateInterviews(
  interviews: readonly CandidateInterview[],
  now: number = Date.now(),
): CandidateInterviewGroups {
  const upcoming: CandidateInterview[] = [];
  const past: CandidateInterview[] = [];
  for (const interview of interviews) {
    const end = Date.parse(interview.endAt);
    if (interview.status === 'CANCELLED' || (!Number.isNaN(end) && end <= now)) {
      past.push(interview);
    } else {
      upcoming.push(interview);
    }
  }
  upcoming.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  past.sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));
  return { upcoming, past };
}

export const INTERVIEW_STATUS_LABEL: Record<InterviewStatus, string> = {
  SCHEDULED: 'Scheduled',
  RESCHEDULED: 'Rescheduled',
  CANCELLED: 'Cancelled',
};

export function locationKindLabel(type: InterviewLocationType): string {
  return type === 'ONLINE' ? 'Online' : 'In person';
}

function parsed(dateTime: string): Date | null {
  const date = new Date(dateTime);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The interview's date and start-end time in the viewer's own time zone, with its zone named. */
export function formatInterviewWhen(startAt: string, endAt: string, locale?: string): string {
  const start = parsed(startAt);
  const end = parsed(endAt);
  if (!start) {
    return '—';
  }
  const datePart = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(start);
  const startTime = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(start);
  if (!end) {
    return `${datePart}, ${startTime}`;
  }
  const endTime = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(end);
  return `${datePart}, ${startTime} – ${endTime}`;
}

function icsUtc(iso: string): string {
  const date = parsed(iso);
  if (!date) {
    return '';
  }
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function icsFold(line: string): string {
  // RFC 5545 asks for lines no longer than 75 octets; fold with CRLF + space.
  if (line.length <= 75) {
    return line;
  }
  const parts: string[] = [];
  let rest = line;
  let limit = 75;
  while (rest.length > limit) {
    parts.push(rest.slice(0, limit));
    rest = rest.slice(limit);
    limit = 74;
  }
  parts.push(rest);
  return parts.join('\r\n ');
}

/** What the calendar file needs. A candidate's interview names its panel, an interviewer's its candidate. */
export type CalendarInterview = Pick<
  CandidateInterview,
  'id' | 'jobTitle' | 'roundName' | 'startAt' | 'endAt' | 'locationType' | 'location'
> & { panel?: CandidateInterview['panel']; candidateName?: string };

/** A standards-compliant iCalendar file for an interview; opens in Google and Outlook calendars. */
export function interviewIcs(interview: CalendarInterview, now: Date = new Date()): string {
  const job = `${interview.jobTitle ?? 'Job'} - ${interview.roundName}`;
  const subject = interview.candidateName ? `${interview.candidateName} - ${job}` : job;
  const title = `Interview: ${subject}`;
  const withWhom =
    interview.candidateName ?? (interview.panel?.map((member) => member.name).join(', ') || 'the interview panel');
  const description = `${interview.roundName} with ${withWhom}. ${locationKindLabel(interview.locationType)}.`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TalentPipe//Interviews//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:interview-${interview.id}@talentpipe`,
    `DTSTAMP:${icsUtc(now.toISOString())}`,
    `DTSTART:${icsUtc(interview.startAt)}`,
    `DTEND:${icsUtc(interview.endAt)}`,
    `SUMMARY:${icsEscape(title)}`,
    `LOCATION:${icsEscape(interview.location)}`,
    `DESCRIPTION:${icsEscape(description)}`,
    'STATUS:CONFIRMED',
  ];
  if (interview.locationType === 'ONLINE' && /^https?:\/\//i.test(interview.location)) {
    lines.splice(lines.length - 1, 0, `URL:${icsEscape(interview.location)}`);
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(icsFold).join('\r\n')}\r\n`;
}

/** Downloads the interview as an .ics file the browser hands to the calendar app. */
export function downloadInterviewIcs(interview: CalendarInterview): void {
  const blob = new Blob([interviewIcs(interview)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `interview-${interview.id}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
