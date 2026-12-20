import { apiErrorMessage } from '../api/client';
import { apiErrorStatus } from '../api/errors';

/** Why an application did not go through, where the status code alone cannot say. */
export type ApplyErrorReason =
  | 'already-applied'
  /** The stored profile lacks something the server requires before it takes a CV. */
  | 'profile-incomplete'
  | 'cv-upload'
  /** It failed, and the candidate could not be taken back out of the Talent Pool either. */
  | 'left-in-talent-pool';

export class ApplyError extends Error {
  constructor(
    readonly reason: ApplyErrorReason,
    /** What the server answered, when it was asked. */
    readonly source?: unknown,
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

export function describeApplyError(err: unknown): ApplyFailure {
  if (err instanceof ApplyError) {
    switch (err.reason) {
      case 'already-applied':
        return {
          message: 'You have already applied for this job, so there is nothing more to send.',
          link: { to: '/applications', label: 'See your applied jobs' },
        };
      case 'profile-incomplete':
        return {
          message: 'Your profile needs a valid name, ID number, email and phone number before you can upload a CV.',
          link: PROFILE_LINK,
        };
      case 'cv-upload':
        return { message: `Your application was not sent: ${apiErrorMessage(err.source, 'we could not upload your CV. Please try again.')}` };
      case 'left-in-talent-pool':
        return {
          message: `${describeApplyError(err.source).message} Your CV was also left in the Talent Pool; you can leave it from your profile.`,
          link: PROFILE_LINK,
        };
    }
  }
  const status = apiErrorStatus(err);
  if (status === 404) return { message: 'This job is no longer available.' };
  // A closed vacancy or a passed deadline: the server's sentence says which, and when.
  return { message: status !== null && status >= 500 ? GENERIC : apiErrorMessage(err, GENERIC) };
}
