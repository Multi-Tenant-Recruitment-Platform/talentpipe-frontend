import type { ApplicantBand, ApplicantQuery, ApplicantSort } from '../api/applicants';
import type {
  ApplicantCounts,
  ApplicantHistoryEntry,
  ApplicantReview,
  ApplicantRow,
  ApplicantThresholds,
  ApplicationEventType,
  HistoryOrigin,
  ReviewStatus,
} from '../api/types';

/**
 * Rules for a vacancy's applicant dashboard: what each review status is
 * called and how it looks, which filter pills exist and what they count, and
 * how the list's state lives in the URL. Plain functions, so the components
 * hold markup and state only.
 *
 * <p>The ranking itself is the server's (advanced, then manual review, then
 * pending, then hired, then rejected; highest score first within each), so paging and the
 * counts always agree. Nothing here re-sorts a page.</p>
 */

/** A colour family from the token palette; each pairs a tint with a text colour that passes contrast on it. */
export type Tone = 'success' | 'warning' | 'error' | 'highlight' | 'neutral';

/** Tailwind utilities for a tone: background tint and readable text. Colour is never the only signal. */
export const TONE_CLASS: Record<Tone, string> = {
  success: 'bg-success-bg text-success-text',
  warning: 'bg-warning-bg text-warning-text',
  error: 'bg-error-bg text-error-text',
  highlight: 'bg-highlight-bg text-highlight-text',
  neutral: 'bg-slate-100 text-slate-600',
};

export const REVIEW_STATUS: Record<ReviewStatus, { label: string; tone: Tone }> = {
  AUTO_ADVANCED: { label: 'Auto-advanced', tone: 'success' },
  ADVANCED_BY_RECRUITER: { label: 'Advanced by recruiter', tone: 'highlight' },
  MANUAL_REVIEW: { label: 'Manual review', tone: 'warning' },
  PENDING_SCREENING: { label: 'Awaiting review', tone: 'neutral' },
  HIRED: { label: 'Hired', tone: 'success' },
  AUTO_REJECTED: { label: 'Auto-rejected', tone: 'error' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
};

export type OverrideTargetStatus = 'ADVANCED_BY_RECRUITER' | 'REJECTED' | 'MANUAL_REVIEW';

/** Whether the status was set automatically by thresholds and may be overridden. */
export function isAutomatedDecision(status: ReviewStatus): boolean {
  return status === 'AUTO_ADVANCED' || status === 'AUTO_REJECTED';
}

/** Legal override targets for an automated decision. */
export function overrideTargetsFor(
  status: ReviewStatus,
): { value: OverrideTargetStatus; label: string }[] {
  if (status === 'AUTO_REJECTED') {
    return [{ value: 'ADVANCED_BY_RECRUITER', label: 'Move to Interview' }];
  }
  if (status === 'AUTO_ADVANCED') {
    return [
      { value: 'MANUAL_REVIEW', label: 'Send to Manual Review' },
      { value: 'REJECTED', label: 'Reject application' },
    ];
  }
  return [];
}

/** The filter pills, in order, with the count each shows. */
export const BANDS: { id: ApplicantBand; label: string; count: (counts: ApplicantCounts) => number }[] = [
  { id: 'all', label: 'All', count: (c) => c.all },
  { id: 'pending', label: 'Awaiting Review', count: (c) => c.pending },
  { id: 'manual', label: 'Manual Review', count: (c) => c.manualReview },
  { id: 'auto', label: 'Advanced', count: (c) => c.autoAdvanced },
  { id: 'hired', label: 'Hired', count: (c) => c.hired },
  { id: 'rejected', label: 'Rejected', count: (c) => c.rejected },
];

/** Whether a recruiter still has to decide: a new application, or one sent back for review. */
export function awaitsRecruiter(status: ReviewStatus): boolean {
  return status === 'PENDING_SCREENING' || status === 'MANUAL_REVIEW';
}

/** How many applicants a recruiter still has to decide on. */
export function needReview(counts: Pick<ApplicantCounts, 'pending' | 'manualReview'>): number {
  return counts.pending + counts.manualReview;
}

export const EMPTY_COUNTS: ApplicantCounts = {
  all: 0,
  autoAdvanced: 0,
  advancedByRecruiter: 0,
  manualReview: 0,
  pending: 0,
  rejected: 0,
  withdrawn: 0,
  hired: 0,
};

/** The score badge's tone: which side of the vacancy's thresholds it falls. */
export function scoreTone(score: number, thresholds: ApplicantThresholds): Tone {
  if (score >= thresholds.auto) return 'success';
  if (score >= thresholds.manual) return 'warning';
  return 'error';
}

/** What the score cell says when there is no number to show. */
export function scorePlaceholder(row: Pick<ApplicantRow, 'scoreStatus' | 'reviewStatus'>): string {
  if (row.scoreStatus === 'UNSUPPORTED_CV') return 'Unsupported CV';
  if (row.scoreStatus === 'SCORING_FAILED') return 'Not scored';
  // The score appears once the AI has read both the CV and the vacancy.
  if (awaitsRecruiter(row.reviewStatus)) return 'Match pending';
  return 'No score';
}

/** The line above the list saying what its order is. */
export function orderSentence(sort: ApplicantSort, blindMode = false): string {
  // Sorting hidden names would hint at who is who, so the server uses the applicant number instead.
  if (sort === 'name' && blindMode) return 'Sorted by applicant number.';
  return ORDER_SENTENCE[sort];
}

const ORDER_SENTENCE: Record<ApplicantSort, string> = {
  default: 'Ranked by review status, then Semantic Match.',
  score: 'Ranked by Semantic Match, highest first.',
  appliedAt: 'Sorted by application date, newest first.',
  name: 'Sorted by name, A to Z.',
};

/** The stage cell: the pipeline stage, or — for a vacancy without one — where the review stands. */
export function stageLabel(row: Pick<ApplicantRow, 'currentStage' | 'reviewStatus'>): string {
  if (row.currentStage) return row.currentStage.name;
  return IMPLICIT_STEPS[implicitStep(row.reviewStatus)];
}

/** Steps a vacancy without a pipeline still goes through. */
const IMPLICIT_STEPS = ['Applied', 'Screening', 'Interview'];

/** Which of {@link IMPLICIT_STEPS} an application is on: advanced ones have gone on to interview. */
function implicitStep(status: ReviewStatus): number {
  if (status === 'PENDING_SCREENING') return 0;
  if (status === 'AUTO_ADVANCED' || status === 'ADVANCED_BY_RECRUITER' || status === 'HIRED') return 2;
  return 1;
}

/** One sentence under the heading saying what the score's colours mean for this vacancy. */
export function thresholdsSentence(thresholds: ApplicantThresholds): string {
  const rule = `A score of ${thresholds.auto} or more is a strong match, ${thresholds.manual} or more a possible one. A recruiter decides every application.`;
  return thresholds.fromPipeline
    ? rule
    : `${rule} This vacancy has no pipeline of its own, so the default thresholds apply.`;
}

// ---------------------------------------------------------------------------
// URL state: ?band=manual&q=perera&sort=score&page=2
// ---------------------------------------------------------------------------

export const PAGE_SIZE = 20;

const BAND_IDS = new Set<string>(BANDS.map((band) => band.id));
const SORTS = new Set<ApplicantSort>(['default', 'score', 'appliedAt', 'name']);

export const DEFAULT_QUERY: ApplicantQuery = { band: 'all', q: '', sort: 'default', page: 0, size: PAGE_SIZE };

/** The list's state from the URL; anything unknown or malformed falls back to the default. */
export function parseApplicantQuery(params: URLSearchParams): ApplicantQuery {
  const band = params.get('band') ?? 'all';
  const sort = params.get('sort') ?? 'default';
  const page = Number.parseInt(params.get('page') ?? '1', 10);
  return {
    band: BAND_IDS.has(band) ? (band as ApplicantBand) : 'all',
    q: (params.get('q') ?? '').slice(0, 100),
    sort: SORTS.has(sort as ApplicantSort) ? (sort as ApplicantSort) : 'default',
    // Pages are 1-based in the address bar, for people; 0-based on the wire.
    page: Number.isFinite(page) && page > 1 ? page - 1 : 0,
    size: PAGE_SIZE,
  };
}

/**
 * Writes the list's state into `params`, leaving any other keys (the page's
 * own) alone and dropping defaults so a plain link stays plain.
 */
export function writeApplicantQuery(params: URLSearchParams, query: ApplicantQuery): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (key: string, value: string, fallback: string) => {
    if (value === fallback) next.delete(key);
    else next.set(key, value);
  };
  set('band', query.band, 'all');
  set('q', query.q.trim(), '');
  set('sort', query.sort, 'default');
  set('page', String(query.page + 1), '1');
  return next;
}

/** How many applications arrived since `before`, for the "new applicants" pill. Never negative. */
export function newArrivals(before: ApplicantCounts | null, after: ApplicantCounts): number {
  return before ? Math.max(0, after.all - before.all) : 0;
}

/** Whether a summary says the list on screen is out of date. */
export function summaryChanged(
  shown: { counts: ApplicantCounts; lastChangedAt: string | null },
  latest: { counts: ApplicantCounts; lastChangedAt: string | null },
): boolean {
  if (shown.lastChangedAt !== latest.lastChangedAt) return true;
  return (Object.keys(shown.counts) as (keyof ApplicantCounts)[]).some(
    (key) => shown.counts[key] !== latest.counts[key],
  );
}

// ---------------------------------------------------------------------------
// One application: the panel
// ---------------------------------------------------------------------------

/** Whether a score came from the local stand-in scorer rather than the AI service. */
export function isDemoScore(modelVersion: string | null | undefined): boolean {
  return !!modelVersion && modelVersion.startsWith('stub');
}

/** Which side of the vacancy's thresholds a score falls, in words. */
export function matchBand(score: number, thresholds: Pick<ApplicantThresholds, 'auto' | 'manual'>): string {
  if (score >= thresholds.auto) return 'Strong match';
  if (score >= thresholds.manual) return 'Possible match';
  return 'Low match';
}

/** The thresholds a review's score is read against: the ones sent with it, or the vacancy's. */
export function reviewThresholds(review: Pick<ApplicantReview, 'score' | 'thresholds'>): ApplicantThresholds {
  return {
    auto: review.score?.autoThresholdUsed ?? review.thresholds.auto,
    manual: review.score?.manualThresholdUsed ?? review.thresholds.manual,
    fromPipeline: review.thresholds.fromPipeline,
  };
}

/**
 * What the match score says and who decides, in one or two sentences. The
 * score is advice: it never moves an application, so nothing here says it did.
 */
export function verdictSentence(review: Pick<ApplicantReview, 'score' | 'thresholds' | 'application'>): string {
  const { score } = review;
  const status = review.application.reviewStatus;
  if (status === 'WITHDRAWN') return 'The candidate withdrew this application.';
  if (!score || score.overallScore === null) {
    if (score?.status === 'UNSUPPORTED_CV') {
      return 'No readable text was found in this CV after fallback extraction. This application was not scored and requires manual review.';
    }
    if (score?.status === 'SCORING_FAILED') return "This CV couldn't be scored, so it needs a person to read it.";
    if (awaitsRecruiter(status)) {
      return "There is no match score yet. It appears once the AI has read the CV and the vacancy; you don't have to wait for it to decide.";
    }
    return 'There is no AI score for this application.';
  }
  const value = score.overallScore;
  const { auto, manual } = reviewThresholds(review);
  let sentence: string;
  if (value >= auto) {
    sentence = `Scored ${value}, a strong match: at or above ${auto}.`;
  } else if (value >= manual) {
    sentence = `Scored ${value}, a possible match: between ${manual} and ${auto}.`;
  } else {
    sentence = `Scored ${value}, a low match: below ${manual}.`;
  }
  if (awaitsRecruiter(status)) return `${sentence} It is waiting for a recruiter to decide.`;
  if (status === 'ADVANCED_BY_RECRUITER') return `${sentence} A recruiter has advanced them.`;
  if (status === 'HIRED') return `${sentence} They were hired.`;
  if (status === 'AUTO_REJECTED') return `${sentence} The application was automatically rejected.`;
  if (status === 'REJECTED') return `${sentence} The application was rejected.`;
  return sentence;
}

/** How each kind of history line reads, and its tint on the timeline. */
export const HISTORY_LABEL: Record<ApplicationEventType, { label: string; tone: Tone }> = {
  SUBMITTED: { label: 'Applied', tone: 'neutral' },
  AI_SCREENED: { label: 'Screened by AI', tone: 'highlight' },
  SCREENING_FAILED: { label: "Couldn't be screened", tone: 'warning' },
  SCREENING_SKIPPED: { label: 'Sent to manual review', tone: 'warning' },
  ADVANCED: { label: 'Advanced', tone: 'success' },
  SHORTLISTED: { label: 'Shortlisted', tone: 'success' },
  STAGE_CHANGED: { label: 'Moved stage', tone: 'neutral' },
  STATUS_CHANGED: { label: 'Status changed', tone: 'neutral' },
  REJECTED: { label: 'Rejected', tone: 'error' },
  HIRED: { label: 'Hired', tone: 'success' },
  WITHDRAWN: { label: 'Withdrew', tone: 'neutral' },
  INTERVIEW_RESULT: { label: 'Interview result', tone: 'highlight' },
  DECISION_OVERRIDDEN: { label: 'Decision overridden', tone: 'highlight' },
};

/** How one history line reads. Moving a hired applicant back is a stage change, but what matters is that the hire was undone. */
export function historyLabel(
  entry: Pick<ApplicantHistoryEntry, 'type' | 'fromReviewStatus' | 'toReviewStatus'>,
): { label: string; tone: Tone } {
  if (entry.fromReviewStatus === 'HIRED' && entry.toReviewStatus !== 'HIRED') {
    return { label: 'Hire undone', tone: 'warning' };
  }
  return HISTORY_LABEL[entry.type];
}

/** How each history origin reads on the timeline. */
export const HISTORY_ORIGIN_LABEL: Record<HistoryOrigin, string> = {
  SYSTEM: 'System',
  AUTOMATIC: 'Automatic',
  MANUAL: 'Manual',
};

/**
 * Who caused a history line. The server sends `origin`; older answers without
 * it fall back to the same rule (AI screening is automatic, a named actor is
 * manual, everything else is the system).
 */
export function historyOriginOf(
  entry: Pick<ApplicantHistoryEntry, 'type' | 'actorName' | 'origin'>,
): HistoryOrigin {
  if (entry.origin) return entry.origin;
  if (
    entry.type === 'AI_SCREENED' ||
    entry.type === 'SCREENING_FAILED' ||
    entry.type === 'SCREENING_SKIPPED'
  ) {
    return 'AUTOMATIC';
  }
  return entry.actorName ? 'MANUAL' : 'SYSTEM';
}

export interface PipelineSteps {
  titles: string[];
  /** Index of the step the applicant is on. */
  current: number;
  /** `error` when the application ended there (rejected or withdrawn). */
  status: 'process' | 'error' | 'finish';
}

/**
 * Where the applicant is, as steps: the vacancy's own pipeline when it has
 * one, otherwise Applied → Screening → Interview.
 */
export function pipelineSteps(review: Pick<ApplicantReview, 'stages' | 'currentStageId' | 'application'>): PipelineSteps {
  const status = review.application.reviewStatus;
  const ended = status === 'AUTO_REJECTED' || status === 'REJECTED' || status === 'WITHDRAWN';
  if (review.stages.length > 0) {
    const ordered = [...review.stages].sort((a, b) => a.position - b.position);
    const index = ordered.findIndex((stage) => stage.id === review.currentStageId);
    const current = Math.max(0, index);
    const onboarded = ordered[current]?.type === 'ONBOARD';
    return {
      titles: ordered.map((stage) => stage.name),
      current,
      status: ended ? 'error' : onboarded ? 'finish' : 'process',
    };
  }
  // Waiting to be screened is the screening step in progress, not still "applied".
  const current = Math.max(1, implicitStep(status));
  return { titles: IMPLICIT_STEPS, current, status: ended ? 'error' : 'process' };
}

/** Whether the applicant is on the Onboard stage: hired, and the point where blind mode stops hiding who they are. */
export function reachedOnboard(review: Pick<ApplicantReview, 'stages' | 'currentStageId'>): boolean {
  return review.stages.some((stage) => stage.id === review.currentStageId && stage.type === 'ONBOARD');
}

/** The address of one applicant's panel, keeping the list's filters so closing returns to the same view. */
export function applicantPath(jobId: string, applicationId: string, search = ''): string {
  return `/dashboard/applicants/${encodeURIComponent(jobId)}/${encodeURIComponent(applicationId)}${search}`;
}

/** The address of a vacancy's applicant list, with its filters. */
export function vacancyApplicantsPath(jobId: string, search = ''): string {
  return `/dashboard/applicants/${encodeURIComponent(jobId)}${search}`;
}
