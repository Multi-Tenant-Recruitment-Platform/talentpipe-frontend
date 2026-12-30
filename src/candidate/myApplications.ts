import type {
  ApplicationStatus,
  CandidateApplicationResponse,
  CvWarningResponse,
  JobSummary,
  PipelineStageType,
} from '../api/types';
import { jobPath } from '../jobs/jobPaths';

/**
 * Rules for the candidate's Applied jobs page: what each status means to the
 * person who applied, how far along the hiring steps it is, and how each
 * application is matched with the job advert it was sent to.
 *
 * The stepper follows the real stage on the application: Applied, In review,
 * Interview, then Hired (or Closed when the application was rejected or
 * withdrawn). An old server that predates the stage fields falls back to the
 * status alone.
 */

export const APPLICATION_STAGES = ['APPLIED', 'IN_REVIEW', 'INTERVIEW', 'HIRED'] as const;

export type ApplicationStage = 'APPLIED' | 'IN_REVIEW' | 'INTERVIEW' | 'HIRED' | 'CLOSED';

export const STAGE_LABELS: Record<ApplicationStage, string> = {
  APPLIED: 'Applied',
  IN_REVIEW: 'In review',
  INTERVIEW: 'Interview',
  HIRED: 'Hired',
  CLOSED: 'Closed',
};

/** The steps shown on the card, plus which one is current and how many earlier ones were reached. */
export interface ApplicationProgress {
  steps: { key: ApplicationStage; label: string }[];
  current: number;
  /** Earlier steps the application genuinely reached (for a closed application: stop index). */
  done: number;
  closed: boolean;
}

/** The status colour in each strength the page uses it at. */
export interface StatusTone {
  /** Solid fill: the card's accent edge, the status dot, done steps on the track. */
  solid: string;
  /** Pale tint behind the status message. */
  soft: string;
  /** Text on the tint; clears 4.5:1 on it. */
  text: string;
}

export interface StatusMeta {
  label: string;
  /** Pill colours: a tint, a matching border and text that clears 4.5:1 on it. */
  className: string;
  tone: StatusTone;
  /** One sentence telling the candidate what this status means for them. */
  description: string;
  /** Rejected and withdrawn: it ended without the job. */
  closed: boolean;
}

/** Nothing more will happen: hired, rejected or withdrawn. The server refuses to withdraw one of these. */
export function isFinished(status: string): boolean {
  return status === 'HIRED' || applicationStatusMeta(status).closed;
}

const NEUTRAL = 'border-slate-200 bg-slate-100 text-slate-700';
const NEUTRAL_TONE: StatusTone = { solid: 'bg-slate-500', soft: 'bg-slate-50', text: 'text-slate-700' };

/**
 * Each status has its own colour, so a candidate can scan the list by colour:
 * blue in review, purple shortlisted, orange interview, green offered, red
 * rejected. The label always says the status in words too, so the colour is
 * never the only signal.
 */
const STATUS_META: Record<ApplicationStatus, StatusMeta> = {
  APPLIED: {
    label: 'Applied',
    className: NEUTRAL,
    tone: NEUTRAL_TONE,
    description: 'Sent. The company has received your application.',
    closed: false,
  },
  IN_REVIEW: {
    label: 'In review',
    className: 'border-primary-100 bg-primary-50 text-primary-700',
    tone: { solid: 'bg-primary-600', soft: 'bg-primary-50', text: 'text-primary-700' },
    description: 'The hiring team is reviewing your application.',
    closed: false,
  },
  SHORTLISTED: {
    label: 'Shortlisted',
    className: 'border-highlight-bg bg-highlight-bg text-highlight-text',
    tone: { solid: 'bg-highlight-text', soft: 'bg-highlight-bg', text: 'text-highlight-text' },
    description: 'You made the shortlist. The company may contact you about next steps.',
    closed: false,
  },
  INTERVIEW: {
    label: 'Interview',
    className: 'border-warning-bg bg-warning-bg text-warning-text',
    tone: { solid: 'bg-warning', soft: 'bg-warning-bg', text: 'text-warning-text' },
    description: 'You have been invited to interview.',
    closed: false,
  },
  OFFERED: {
    label: 'Offered',
    className: 'border-success-bg bg-success-bg text-success-text',
    tone: { solid: 'bg-success', soft: 'bg-success-bg', text: 'text-success-text' },
    description: 'The company has made you an offer.',
    closed: false,
  },
  HIRED: {
    label: 'Hired',
    className: 'border-success-bg bg-success-bg text-success-text',
    tone: { solid: 'bg-success', soft: 'bg-success-bg', text: 'text-success-text' },
    description: 'Congratulations, you got the job.',
    closed: false,
  },
  REJECTED: {
    label: 'Rejected',
    className: 'border-error-bg bg-error-bg text-error-text',
    tone: { solid: 'bg-error', soft: 'bg-error-bg', text: 'text-error-text' },
    description: 'The company decided not to move forward with this application.',
    closed: true,
  },
  WITHDRAWN: {
    label: 'Withdrawn',
    className: NEUTRAL,
    tone: NEUTRAL_TONE,
    description: 'You withdrew this application.',
    closed: true,
  },
};

const isKnownStatus = (status: string): status is ApplicationStatus => Object.prototype.hasOwnProperty.call(STATUS_META, status);

/** "ON_HOLD" → "On hold": a status the page does not know yet is still shown by name. */
function humanize(status: string): string {
  const words = status.toLowerCase().replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Unknown';
}

export function applicationStatusMeta(status: string): StatusMeta {
  if (isKnownStatus(status)) {
    return STATUS_META[status];
  }
  return { label: humanize(status), className: NEUTRAL, tone: NEUTRAL_TONE, description: '', closed: false };
}

/** How far the real stage has progressed: Applied 0, In review 1, Interview 2, Onboard/Hired 3. */
function stageRank(currentStageType: PipelineStageType | null | undefined, status: string): number {
  if (currentStageType === 'ONBOARD') return 3;
  if (currentStageType === 'INTERVIEW') return 2;
  if (currentStageType === 'SCREENING') return 1;
  if (currentStageType === 'POST_APPLICATION') return 0;
  // Older servers: only the status is available.
  switch (status) {
    case 'HIRED':
    case 'OFFERED':
      return 3;
    case 'SHORTLISTED':
    case 'INTERVIEW':
      return 2;
    case 'IN_REVIEW':
      return 1;
    default:
      return 0;
  }
}

/**
 * The real hiring steps for one application. Rejected and withdrawn track a
 * Closed final step rather than pretending they are still in progress.
 */
export function applicationProgress(
  job: Pick<AppliedJob, 'status' | 'currentStageType'>,
): ApplicationProgress {
  const meta = applicationStatusMeta(job.status);
  const rank = stageRank(job.currentStageType ?? null, job.status);
  if (meta.closed) {
    return {
      steps: [
        { key: 'APPLIED', label: STAGE_LABELS.APPLIED },
        { key: 'IN_REVIEW', label: STAGE_LABELS.IN_REVIEW },
        { key: 'INTERVIEW', label: STAGE_LABELS.INTERVIEW },
        { key: 'CLOSED', label: STAGE_LABELS.CLOSED },
      ],
      current: 3,
      done: Math.min(rank, 2),
      closed: true,
    };
  }
  return {
    steps: [
      { key: 'APPLIED', label: STAGE_LABELS.APPLIED },
      { key: 'IN_REVIEW', label: STAGE_LABELS.IN_REVIEW },
      { key: 'INTERVIEW', label: STAGE_LABELS.INTERVIEW },
      { key: 'HIRED', label: STAGE_LABELS.HIRED },
    ],
    current: Math.min(rank, 3),
    done: Math.min(rank, 3),
    closed: false,
  };
}

/** One row on the page: the application plus what its job advert adds. */
export interface AppliedJob {
  id: string;
  jobTitle: string;
  /** Null when the advert is gone and no other application names the company. */
  companyName: string | null;
  companyLogoUrl: string | null;
  /** Link to the advert, or null once it is closed or unpublished. */
  jobPath: string | null;
  status: string;
  /** The real stage the server reported, when it sent one. */
  currentStageType?: PipelineStageType | null;
  currentStageName?: string | null;
  submittedAt: string;
  /** Null until the status changes after submission. */
  updatedAt: string | null;
  /** When they were hired; null for every other status. */
  hiredAt?: string | null;
  /** Unsupported CV warning when fallback extraction found no readable text. */
  cvWarning?: CvWarningResponse | null;
}

/**
 * Pairs each application with its public advert. The application only carries
 * the job title, so the company comes from the advert. A closed advert is no
 * longer public; its company is then borrowed from another application to the
 * same company (same tenant) whose advert is still up, or left unknown.
 * Newest application first.
 */
export function toAppliedJobs(
  applications: readonly CandidateApplicationResponse[],
  jobsById: ReadonlyMap<string, JobSummary | null>,
): AppliedJob[] {
  const companyByTenant = new Map<string, Pick<JobSummary, 'companyName' | 'companyLogoUrl'>>();
  for (const application of applications) {
    const job = jobsById.get(application.jobId);
    if (job && !companyByTenant.has(application.tenantId)) {
      companyByTenant.set(application.tenantId, job);
    }
  }

  return applications
    .map((application): AppliedJob => {
      const job = jobsById.get(application.jobId) ?? null;
      const company = job ?? companyByTenant.get(application.tenantId) ?? null;
      const changed = application.updatedAt && application.updatedAt !== application.createdAt;
      return {
        id: application.id,
        jobTitle: application.jobTitle || job?.title || 'Untitled role',
        companyName: company?.companyName || null,
        companyLogoUrl: company?.companyLogoUrl ?? null,
        jobPath: job ? jobPath(job) : null,
        status: application.status,
        currentStageType: application.currentStageType ?? null,
        currentStageName: application.currentStageName ?? null,
        submittedAt: application.createdAt,
        updatedAt: changed ? application.updatedAt : null,
        hiredAt: application.hiredAt ?? null,
        cvWarning: application.cvWarning ?? null,
      };
    })
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt));
}

export type ApplicationsView = 'all' | 'active' | 'closed';

export function inView(job: Pick<AppliedJob, 'status'>, view: ApplicationsView): boolean {
  if (view === 'all') {
    return true;
  }
  const finished = isFinished(job.status);
  return view === 'closed' ? finished : !finished;
}

/** How many applications reached an interview or beyond, and how many were hired. */
export function progressCounts(
  jobs: readonly Pick<AppliedJob, 'status' | 'currentStageType'>[],
): { interviewing: number; hired: number } {
  return {
    interviewing: jobs.filter((job) => {
      const progress = applicationProgress(job);
      return progress.closed ? progress.done >= 2 : progress.current >= 2;
    }).length,
    hired: jobs.filter((job) => !applicationStatusMeta(job.status).closed
      && (job.status === 'HIRED' || job.currentStageType === 'ONBOARD')).length,
  };
}

export function viewCounts(jobs: readonly Pick<AppliedJob, 'status'>[]): Record<ApplicationsView, number> {
  const closed = jobs.filter((job) => inView(job, 'closed')).length;
  return { all: jobs.length, active: jobs.length - closed, closed };
}
