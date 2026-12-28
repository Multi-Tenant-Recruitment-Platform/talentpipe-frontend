import { apiErrorMessage } from '../api/client';
import { apiErrorStatus } from '../api/errors';
import { formatCalendarDate } from '../utils/format';

/** What the form tells the candidate, and where they can go about it. */
export interface ApplyFailure {
  message: string;
  link?: { to: string; label: string };
}

const GENERIC = 'We could not submit your application. Please check your connection and try again.';

/** Why an application did not go through, in words the candidate can act on. */
export function describeApplyError(err: unknown): ApplyFailure {
  const status = apiErrorStatus(err);
  if (status === 409) {
    return {
      message: 'You have already applied for this job, so there is nothing more to send.',
      link: { to: '/applications', label: 'See your applied jobs' },
    };
  }
  if (status === 404) return { message: 'This job is no longer available.' };
  if (status !== null && status >= 500) return { message: GENERIC };
  const message = apiErrorMessage(err, GENERIC);
  // A closed vacancy or a passed deadline: the server's sentence says which, with the date as "2026-12-01".
  return { message: status === 422 ? message.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (date) => formatCalendarDate(date)) : message };
}
