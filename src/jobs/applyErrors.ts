import { apiErrorMessage } from '../api/client';
import { apiErrorStatus } from '../api/errors';
import { formatCalendarDate } from '../utils/format';

/** Why an application did not go through, where the status code alone cannot say. */
export type ApplyErrorReason =
  | 'already-applied'
  /** A new CV from someone who neither is in the Talent Pool nor chose to join; the server would refuse it. */
  | 'cv-needs-talent-pool'
  /** The stored profile lacks something the server requires before it takes a CV. */
  | 'profile-incomplete'
  | 'cv-upload'
  /** The CV was saved to the profile, then the application itself failed; `source` says why. */
  | 'refused-after-upload';

/** What a failed attempt left behind on the candidate's profile. */
export type ProfileChange =
  | 'cv-saved'
  | 'cv-saved-and-joined'
  /** The old CV had to go before the new one could be added, and adding it failed. */
  | 'cv-removed'
  /** The server never answered, so the upload may or may not have been saved. */
  | 'unknown';

export class ApplyError extends Error {
  constructor(
    readonly reason: ApplyErrorReason,
    /** What the server answered, when it was asked. */
    readonly source?: unknown,
    readonly profileChange?: ProfileChange,
  ) {
    super(reason);
    this.name = 'ApplyError';
  }
}

/** What the form tells the candidate, and where they can go about it. */
export interface ApplyFailure {
  message: string;
  link?: { to: string; label: string };
}

const GENERIC = 'We could not submit your application. Please check your connection and try again.';
const PROFILE_LINK = { to: '/profile', label: 'Open My profile' };

const PROFILE_CHANGES: Record<ProfileChange, string> = {
  'cv-saved': 'The CV you chose was saved and is now the one on your profile.',
  'cv-saved-and-joined': 'The CV you chose was saved to your profile, and you have joined the Talent Pool.',
  'cv-removed': 'Your previous CV was removed from your profile, so you have no CV there now.',
  unknown: 'We could not confirm whether the CV on your profile changed, so please check it.',
};

export function describeApplyError(err: unknown): ApplyFailure {
  if (!(err instanceof ApplyError)) return describeServerError(err);
  const failure = describeReason(err);
  if (!err.profileChange) return failure;
  return {
    message: `${failure.message} ${PROFILE_CHANGES[err.profileChange]}`,
    link: failure.link ?? PROFILE_LINK,
  };
}

function describeReason(err: ApplyError): ApplyFailure {
  switch (err.reason) {
    case 'already-applied':
      return {
        message: 'You have already applied for this job, so there is nothing more to send.',
        link: { to: '/applications', label: 'See your applied jobs' },
      };
    case 'cv-needs-talent-pool':
      return { message: 'Your application was not sent: we can only take a CV if you include it in the Talent Pool.' };
    case 'profile-incomplete':
      return {
        message: 'Your profile needs a valid name, ID number, email and phone number before you can upload a CV.',
        link: PROFILE_LINK,
      };
    case 'cv-upload':
      return { message: `Your application was not sent: ${apiErrorMessage(err.source, 'we could not upload your CV. Please try again.')}` };
    case 'refused-after-upload':
      return describeApplyError(err.source);
  }
}

function describeServerError(err: unknown): ApplyFailure {
  const status = apiErrorStatus(err);
  if (status === 404) return { message: 'This job is no longer available.' };
  if (status !== null && status >= 500) return { message: GENERIC };
  const message = apiErrorMessage(err, GENERIC);
  // A closed vacancy or a passed deadline: the server's sentence says which, with the date as "2026-12-01".
  return { message: status === 422 ? message.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (date) => formatCalendarDate(date)) : message };
}
