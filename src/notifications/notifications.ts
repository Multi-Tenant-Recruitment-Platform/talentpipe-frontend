import {
  BellOutlined,
  CalendarOutlined,
  CloseCircleOutlined,
  EyeOutlined,
  FormOutlined,
  RollbackOutlined,
  StarOutlined,
  TrophyOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import type { AppNotification } from '../api/types';
import type { Permission } from '../auth/permissions';
import type { IconComponent } from '../components/ui/icon';
import { applicantPath } from '../dashboard/applicants';
import { interviewFeedbackPath, MY_INTERVIEWS_PATH } from '../dashboard/interviewerInterviews';

/**
 * What a notification says and what it opens. Plain functions, so the bell and
 * the notifications page can never disagree.
 */

type Allow = (permission: Permission) => boolean;

/** The query parameters with which a list page is told which of its items to show. */
export const LINKED_INTERVIEW = 'interview';
export const LINKED_APPLICATION = 'application';

export interface NotificationText {
  title: string;
  detail: string;
  icon: IconComponent;
  /** The icon tile's colours. The title says it in words too. */
  tone: string;
}

const TONES = {
  info: 'bg-primary-50 text-primary-700',
  good: 'bg-highlight-bg text-highlight-text',
  due: 'bg-warning-bg text-warning-text',
  ended: 'bg-error-bg text-error-text',
  quiet: 'bg-slate-100 text-slate-600',
} as const;

/** "Tue, 6 Jan, 10:30", in the reader's own time zone. */
function when(startAt: string): string | null {
  const date = new Date(startAt);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      });
}

const line = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

function statusText(notification: AppNotification, detail: string): NotificationText {
  switch (notification.applicationStatus) {
    case 'IN_REVIEW':
      return { title: 'Your application is being reviewed', detail, icon: EyeOutlined, tone: TONES.info };
    case 'SHORTLISTED':
      return { title: 'You made the shortlist', detail, icon: StarOutlined, tone: TONES.good };
    case 'HIRED':
      return { title: "You're hired!", detail, icon: TrophyOutlined, tone: TONES.good };
    case 'REJECTED':
      return { title: "Your application wasn't taken forward", detail, icon: CloseCircleOutlined, tone: TONES.ended };
    default:
      return { title: 'Your application was updated', detail, icon: EyeOutlined, tone: TONES.info };
  }
}

/** For candidates: about the company and the job, never about how they were judged. */
function candidateText(notification: AppNotification): NotificationText {
  const company = notification.companyName ?? 'the company';
  const { interview, jobTitle } = notification;
  const meeting = line(jobTitle, interview?.roundName, interview && when(interview.startAt));
  switch (notification.type) {
    case 'INTERVIEW_SCHEDULED':
      return { title: `You have an interview with ${company}`, detail: meeting, icon: CalendarOutlined, tone: TONES.info };
    case 'INTERVIEW_RESCHEDULED':
      return { title: `Your interview with ${company} has changed`, detail: meeting, icon: CalendarOutlined, tone: TONES.due };
    case 'INTERVIEW_CANCELLED':
      return {
        title: `Your interview with ${company} was cancelled`,
        detail: line(jobTitle, interview?.roundName),
        icon: CloseCircleOutlined,
        tone: TONES.ended,
      };
    default:
      return statusText(notification, line(jobTitle, notification.companyName));
  }
}

function memberText(notification: AppNotification): NotificationText {
  // The name exactly as the server sent it: under blind hiring it is "Applicant #3".
  const name = notification.applicantName ?? 'an applicant';
  const { interview, jobTitle } = notification;
  const meeting = line(jobTitle, interview?.roundName, interview && when(interview.startAt));
  switch (notification.type) {
    case 'NEW_APPLICATION':
      return { title: `${notification.applicantName ?? 'Someone'} applied`, detail: jobTitle, icon: UserAddOutlined, tone: TONES.info };
    case 'APPLICATION_WITHDRAWN':
      return {
        title: `${notification.applicantName ?? 'Someone'} withdrew their application`,
        detail: jobTitle,
        icon: RollbackOutlined,
        tone: TONES.quiet,
      };
    case 'INTERVIEW_SCHEDULED':
      return { title: `You're interviewing ${name}`, detail: meeting, icon: CalendarOutlined, tone: TONES.info };
    case 'INTERVIEW_RESCHEDULED':
      return { title: `Your interview with ${name} has changed`, detail: meeting, icon: CalendarOutlined, tone: TONES.due };
    case 'INTERVIEW_CANCELLED':
      return {
        title: `Your interview with ${name} was cancelled`,
        detail: line(jobTitle, interview?.roundName),
        icon: CloseCircleOutlined,
        tone: TONES.ended,
      };
    case 'INTERVIEW_PANEL_REMOVED':
      return {
        title: "You're no longer on an interview panel",
        detail: line(jobTitle, interview?.roundName),
        icon: RollbackOutlined,
        tone: TONES.quiet,
      };
    case 'FEEDBACK_OWED':
      return {
        title: `Your feedback on ${name} is due`,
        detail: line(jobTitle, interview?.roundName),
        icon: FormOutlined,
        tone: TONES.due,
      };
    default:
      // A server newer than this page may send a kind it does not know yet.
      return { title: 'Something changed on a job you work on', detail: jobTitle, icon: BellOutlined, tone: TONES.quiet };
  }
}

const isCandidate = (allow: Allow) => allow('applications.viewOwn');

export function describeNotification(notification: AppNotification, allow: Allow): NotificationText {
  return isCandidate(allow) ? candidateText(notification) : memberText(notification);
}

const query = (name: string, id: string) => `?${name}=${encodeURIComponent(id)}`;

/** The page a notification opens. Always one the reader may enter. */
export function notificationPath(notification: AppNotification, allow: Allow): string {
  const { type, jobId, applicationId, interview } = notification;
  if (isCandidate(allow)) {
    return interview
      ? `/interviews${query(LINKED_INTERVIEW, interview.id)}`
      : `/applications${query(LINKED_APPLICATION, applicationId)}`;
  }
  // "My interviews" is for members who conduct interviews; the applicant's own panel lists them too.
  const conducts = allow('interviews.conduct');
  if (type === 'INTERVIEW_PANEL_REMOVED') {
    return conducts ? MY_INTERVIEWS_PATH : notificationsPath(allow);
  }
  if (interview && conducts) {
    return type === 'FEEDBACK_OWED'
      ? interviewFeedbackPath(interview.id)
      : `${MY_INTERVIEWS_PATH}${query(LINKED_INTERVIEW, interview.id)}`;
  }
  return applicantPath(jobId, applicationId);
}

/** The full list: in the workspace for company members, on the public site for candidates. */
export function notificationsPath(allow: Allow): string {
  return isCandidate(allow) ? '/notifications' : '/dashboard/notifications';
}
