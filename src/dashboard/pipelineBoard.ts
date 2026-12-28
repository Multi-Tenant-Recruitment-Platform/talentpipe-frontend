import axios from 'axios';
import { apiErrorMessage } from '../api/client';
import { apiErrorCode, apiErrorDetails } from '../api/errors';
import type {
  ApplicantReview,
  ApplicantRow,
  ApplicantThresholds,
  ApplicantVacancy,
  BoardCard,
  BoardColumn,
  PipelineBoard,
  PipelineStageType,
  ReviewStatus,
  ScorecardRequiredDetails,
} from '../api/types';
import { awaitsRecruiter } from './applicants';
import { STAGE_LABEL } from './pipelineTemplate';

/**
 * Rules for a vacancy's pipeline: which candidates sit in which stage, what
 * each stage asks of them, what a move does to the board before the server
 * confirms it, how a refused move is read, and how one stage's list is searched
 * and sorted. Plain functions, so the components hold markup and state only.
 */

/** What each kind of stage is called on a column's tag. */
export const STAGE_TYPE_LABEL: Record<PipelineStageType, string> = {
  ...STAGE_LABEL,
  INTERVIEW: 'Interview',
};

/**
 * The colour of each kind of stage, from the design tokens only: slate for
 * applications coming in, violet for screening, the brand blue for interviews
 * and green for the hired. Every stage of a kind shares its colour, so the
 * colour says what a stage is, not which one; the type's icon and label say it
 * too, so nothing depends on colour alone.
 *
 * <p>`accent` is the strip along a card's or column's top, `soft` and `text`
 * the type badge (contrast-checked token pairs).</p>
 */
export const STAGE_TONE: Record<PipelineStageType, { accent: string; soft: string; text: string }> = {
  POST_APPLICATION: { accent: 'bg-slate-400', soft: 'bg-slate-100', text: 'text-slate-700' },
  SCREENING: { accent: 'bg-highlight-text', soft: 'bg-highlight-bg', text: 'text-highlight-text' },
  INTERVIEW: { accent: 'bg-primary-500', soft: 'bg-primary-50', text: 'text-primary-700' },
  ONBOARD: { accent: 'bg-success', soft: 'bg-success-bg', text: 'text-success-text' },
};

/**
 * Which interview round a stage is, counted in pipeline order — or null when
 * it is not an interview, or is the only one (a lone "Round 1" says nothing).
 */
export function interviewRound(stage: Pick<BoardColumn, 'id' | 'type'>, stages: BoardColumn[]): number | null {
  if (stage.type !== 'INTERVIEW') return null;
  const rounds = stages.filter((s) => s.type === 'INTERVIEW').sort((a, b) => a.position - b.position);
  if (rounds.length < 2) return null;
  const index = rounds.findIndex((s) => s.id === stage.id);
  return index < 0 ? null : index + 1;
}

/** A saved stage of the job's pipeline, as far as the board needs it. */
export type SavedStage = { id: string; position: number; benchmark: number | null };

/**
 * The interviewer score an interview round asks for, from the job's saved
 * pipeline: matched by the stage's id, or by its place when ids are missing.
 * Null for other stages, or when the saved pipeline isn't known.
 */
export function benchmarkFor(stage: Pick<BoardColumn, 'id' | 'position' | 'type'>, saved: readonly SavedStage[] | null): number | null {
  if (stage.type !== 'INTERVIEW' || !saved) return null;
  const match = saved.find((s) => s.id === stage.id) ?? saved.find((s) => s.position === stage.position);
  return match?.benchmark ?? null;
}

/** The template rule a stage card shows under its name: what it takes to pass the stage. */
export interface StageRule {
  /** Short, on one line: "Strong match ≥ 80 · Possible match ≥ 50". */
  text: string;
  /** The same, one fact per line, for a narrow card. */
  lines: string[];
  /** The same in words, for the card's accessible name. */
  spoken: string;
}

/**
 * What the job's pipeline says a stage asks of a candidate: the screening
 * thresholds on the screening stage, the benchmark on an interview round.
 * Nothing on the first and last stages, or when the rule isn't known.
 */
export function stageRule(
  stage: Pick<BoardColumn, 'type'>,
  { thresholds, benchmark }: Readonly<{ thresholds: ApplicantThresholds | null; benchmark: number | null }>,
): StageRule | null {
  if (stage.type === 'SCREENING' && thresholds?.fromPipeline) {
    const lines = [`Strong match ≥ ${thresholds.auto}`, `Possible match ≥ ${thresholds.manual}`];
    return {
      text: lines.join(' · '),
      lines,
      spoken: `strong match from ${thresholds.auto}, possible match from ${thresholds.manual}`,
    };
  }
  if (stage.type === 'INTERVIEW' && benchmark !== null) {
    const text = `Benchmark ${benchmark} / 100`;
    return { text, lines: [text], spoken: `benchmark ${benchmark} out of 100` };
  }
  return null;
}

/**
 * How candidates leave a stage, in one sentence for the top of its list —
 * the server's own rules; a recruiter may also move someone by hand. Null when
 * there is nothing useful to say (a rule not known).
 */
export function stageGuide(
  stage: Pick<BoardColumn, 'type'>,
  { thresholds, benchmark }: Readonly<{ thresholds: ApplicantThresholds | null; benchmark: number | null }>,
): string | null {
  switch (stage.type) {
    case 'POST_APPLICATION':
      return 'New applications start here. Open one to see its match score, then send it on or reject it.';
    case 'SCREENING':
      if (!thresholds?.fromPipeline) return null;
      return (
        `A score of ${thresholds.auto} or more is a strong match, ${thresholds.manual}–${thresholds.auto - 1} a possible one. ` +
        'The score is advice: a recruiter sends each candidate on or rejects them.'
      );
    case 'INTERVIEW':
      return benchmark === null ? null : `Passing this round takes an interview score of ${benchmark} / 100 or more.`;
    case 'ONBOARD':
      return "Moving a candidate here marks them as hired. After that they can't be rejected or withdraw; moving them back undoes the hire.";
    default:
      return null;
  }
}

/** What a move does to a hire, so it can be confirmed first: makes one, undoes one, or neither. */
export type HireChange = 'hire' | 'undo';

export function hireChange(
  card: Pick<BoardCard, 'reviewStatus' | 'stageId'>,
  toStageId: string,
  stages: Pick<BoardColumn, 'id' | 'type'>[],
): HireChange | null {
  if (card.stageId === toStageId) return null;
  if (card.reviewStatus === 'HIRED') return 'undo';
  return stages.find((stage) => stage.id === toStageId)?.type === 'ONBOARD' ? 'hire' : null;
}

/** Jobs whose title, department or location holds the search, ignoring case and extra spaces. */
export function filterJobs<T extends Pick<ApplicantVacancy, 'title' | 'department' | 'location'>>(jobs: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return jobs;
  return jobs.filter((job) => [job.title, job.department, job.location].some((field) => (field ?? '').toLowerCase().includes(needle)));
}

/** Rejected and withdrawn applicants: out of the process, shown apart in the stage where they stopped. */
export function isInactive(card: Pick<BoardCard, 'reviewStatus'>): boolean {
  return card.reviewStatus === 'REJECTED' || card.reviewStatus === 'WITHDRAWN';
}

/** The active cards of each stage, in the server's order (highest score first). */
export function cardsByStage(board: PipelineBoard): Map<string, BoardCard[]> {
  const columns = new Map<string, BoardCard[]>(board.stages.map((stage) => [stage.id, []]));
  for (const card of board.cards) {
    if (isInactive(card) || !card.stageId) continue;
    columns.get(card.stageId)?.push(card);
  }
  return columns;
}

/**
 * The rejected and withdrawn cards of each stage: where each one stopped (the
 * server keeps a candidate's stage when they leave the process).
 */
export function inactiveByStage(board: PipelineBoard): Map<string, BoardCard[]> {
  const stages = new Map<string, BoardCard[]>(board.stages.map((stage) => [stage.id, []]));
  for (const card of board.cards) {
    if (isInactive(card) && card.stageId) stages.get(card.stageId)?.push(card);
  }
  return stages;
}

/** "2 rejected", "1 withdrawn", "2 rejected · 1 withdrawn" — or null when nobody left the process. */
export function leftProcessText(cards: Pick<BoardCard, 'reviewStatus'>[]): string | null {
  const rejected = cards.filter((card) => card.reviewStatus === 'REJECTED').length;
  const withdrawn = cards.filter((card) => card.reviewStatus === 'WITHDRAWN').length;
  const parts = [rejected ? `${rejected} rejected` : null, withdrawn ? `${withdrawn} withdrawn` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** Every active card in pipeline order: what Previous and Next walk in the applicant panel from the overview. */
export function activeCards(board: PipelineBoard): BoardCard[] {
  const columns = cardsByStage(board);
  return board.stages.flatMap((stage) => columns.get(stage.id) ?? []);
}

/** Every rejected and withdrawn card: the board's own column for them. */
export function inactiveCards(board: PipelineBoard): BoardCard[] {
  return board.cards.filter(isInactive);
}

/** Counts each stage from the cards it holds, after a card moved on the client. */
function recount(board: PipelineBoard, cards: BoardCard[]): PipelineBoard {
  const counts = new Map<string, number>();
  for (const card of cards) {
    if (!isInactive(card) && card.stageId) counts.set(card.stageId, (counts.get(card.stageId) ?? 0) + 1);
  }
  return {
    ...board,
    cards,
    stages: board.stages.map((stage) => ({ ...stage, count: counts.get(stage.id) ?? 0 })),
  };
}

/**
 * The board with one card on another stage — shown at once, before the server
 * answers. It entered that stage now, as far as the board can tell.
 */
export function applyMove(
  board: PipelineBoard,
  applicationId: string,
  toStageId: string,
  at: string = new Date().toISOString(),
): PipelineBoard {
  return recount(
    board,
    board.cards.map((card) =>
      card.applicationId === applicationId ? { ...card, stageId: toStageId, stageEnteredAt: at } : card,
    ),
  );
}

/** The board with one card put in place of its earlier self: back where it was after a refused move. */
export function replaceCard(board: PipelineBoard, next: BoardCard): PipelineBoard {
  return recount(
    board,
    board.cards.map((card) => (card.applicationId === next.applicationId ? next : card)),
  );
}

/**
 * The board after the server confirmed a move. It answers with the application,
 * not a card, so the card takes what changed: its stage, its version (the next
 * move needs it) and its statuses.
 */
export function confirmMove(board: PipelineBoard, review: ApplicantReview): PipelineBoard {
  const { id, version, reviewStatus, status, hiredAt = null } = review.application;
  return recount(
    board,
    board.cards.map((card) =>
      card.applicationId === id
        ? { ...card, stageId: review.currentStageId ?? card.stageId, version, reviewStatus, status, hiredAt }
        : card,
    ),
  );
}

/** The board once an interview round has a scorecard. */
export function markScorecardDefined(board: PipelineBoard, stageId: string): PipelineBoard {
  return {
    ...board,
    stages: board.stages.map((stage) => (stage.id === stageId ? { ...stage, scorecardDefined: true } : stage)),
  };
}

/** Whether a column is an interview round still waiting for its scorecard. */
export function needsScorecard(stage: Pick<BoardColumn, 'type' | 'scorecardDefined'>): boolean {
  return stage.type === 'INTERVIEW' && stage.scorecardDefined === false;
}

/** The few numbers shown above the stages. Whoever is on Onboard is hired, so no longer active. */
export function boardSummary(board: PipelineBoard): {
  active: number;
  needReview: number;
  interviewing: number;
  hired: number;
} {
  let interviewing = 0;
  let hired = 0;
  for (const stage of board.stages) {
    if (stage.type === 'INTERVIEW') interviewing += stage.count;
    if (stage.type === 'ONBOARD') hired += stage.count;
  }
  const active = board.stages.reduce((sum, stage) => sum + stage.count, 0) - hired;
  const needReview = board.cards.filter((card) => awaitsRecruiter(card.reviewStatus)).length;
  return { active, needReview, interviewing, hired };
}

/** What a stage's card on the overview says about the people in it. */
export function stageStats(cards: BoardCard[]): { count: number; needReview: number; averageScore: number | null } {
  const scores = cards.map((card) => card.score).filter((score): score is number => score !== null);
  return {
    count: cards.length,
    needReview: cards.filter((card) => awaitsRecruiter(card.reviewStatus)).length,
    averageScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
  };
}

/** After this many days in one stage, a candidate is flagged as waiting too long. */
export const STALE_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since the candidate entered their stage, or null when the server hasn't said when. */
export function daysInStage(card: Pick<BoardCard, 'stageEnteredAt'>, now: number): number | null {
  if (!card.stageEnteredAt) return null;
  const entered = Date.parse(card.stageEnteredAt);
  if (Number.isNaN(entered)) return null;
  return Math.max(0, Math.floor((now - entered) / DAY_MS));
}

/** Whether a candidate has waited in their stage too long. Nobody hired is waiting for anything. */
export function isStale(card: Pick<BoardCard, 'reviewStatus' | 'stageEnteredAt'>, now: number): boolean {
  const days = daysInStage(card, now);
  return !isInactive(card) && card.reviewStatus !== 'HIRED' && days !== null && days >= STALE_DAYS;
}

/** "Today", "1 day", "12 days". */
export function formatDaysInStage(days: number): string {
  if (days === 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

// ---- One stage's list: search, filter and sort, kept in the address --------------------------------

export type StageSort = 'score' | 'days' | 'newest' | 'name';

export const STAGE_SORTS: { value: StageSort; label: string }[] = [
  { value: 'score', label: 'Highest AI score' },
  { value: 'days', label: 'Longest in stage' },
  { value: 'newest', label: 'Newest applications' },
  { value: 'name', label: 'Name' },
];

export interface StageQuery {
  q: string;
  review: ReviewStatus[];
  sort: StageSort;
}

const REVIEW_STATUSES: ReviewStatus[] = [
  'PENDING_SCREENING',
  'AUTO_ADVANCED',
  'MANUAL_REVIEW',
  'ADVANCED_BY_RECRUITER',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
];

/** The search box filters by name, except in blind mode, where names are only labels. */
export function filterStageCards(
  cards: BoardCard[],
  query: Pick<StageQuery, 'q' | 'review'>,
  blind: boolean,
): BoardCard[] {
  const needle = blind ? '' : query.q.trim().toLocaleLowerCase();
  return cards.filter(
    (card) =>
      (!needle || card.candidateName.toLocaleLowerCase().includes(needle)) &&
      (query.review.length === 0 || query.review.includes(card.reviewStatus)),
  );
}

/** Puts unknown values (null) last, whichever way the rest are ordered. */
function nullsLast(a: number | null, b: number | null, descending: boolean): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return descending ? b - a : a - b;
}

/** Sorted without disturbing the server's order between equals. Missing values always go last. */
export function sortStageCards(cards: BoardCard[], sort: StageSort, now: number): BoardCard[] {
  const sorted = [...cards];
  switch (sort) {
    case 'score':
      return sorted.sort((a, b) => nullsLast(a.score, b.score, true));
    case 'days':
      return sorted.sort((a, b) => nullsLast(daysInStage(a, now), daysInStage(b, now), true));
    case 'newest':
      return sorted.sort((a, b) => Date.parse(b.appliedAt) - Date.parse(a.appliedAt));
    case 'name':
      return sorted.sort((a, b) => a.candidateName.localeCompare(b.candidateName));
  }
}

// ---- Which view is showing, in the address --------------------------------------------------------

export const VIEW_PARAM = 'view';
export const STAGE_PARAM = 'stage';
export const QUERY_PARAM = 'q';
export const REVIEW_PARAM = 'review';
export const SORT_PARAM = 'sort';

export type PipelineView = { kind: 'overview' } | { kind: 'board' } | { kind: 'stage'; stageId: string };

export function parsePipelineView(params: URLSearchParams): PipelineView {
  const stageId = params.get(STAGE_PARAM);
  if (stageId) return { kind: 'stage', stageId };
  return params.get(VIEW_PARAM) === 'board' ? { kind: 'board' } : { kind: 'overview' };
}

export function parseStageQuery(params: URLSearchParams): StageQuery {
  const review = (params.get(REVIEW_PARAM) ?? '')
    .split(',')
    .filter((value): value is ReviewStatus => REVIEW_STATUSES.includes(value as ReviewStatus));
  const sort = STAGE_SORTS.find((option) => option.value === params.get(SORT_PARAM))?.value ?? 'score';
  return { q: params.get(QUERY_PARAM) ?? '', review, sort };
}

/** The address with this list query; defaults are left out, so a clean list has a clean address. */
export function writeStageQuery(params: URLSearchParams, query: StageQuery): URLSearchParams {
  const next = new URLSearchParams(params);
  if (query.q.trim()) next.set(QUERY_PARAM, query.q);
  else next.delete(QUERY_PARAM);
  if (query.review.length) next.set(REVIEW_PARAM, query.review.join(','));
  else next.delete(REVIEW_PARAM);
  if (query.sort !== 'score') next.set(SORT_PARAM, query.sort);
  else next.delete(SORT_PARAM);
  return next;
}

/** Everything a view adds to the address, so switching views starts clean. Job and tab stay. */
function withoutViewState(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const key of [VIEW_PARAM, STAGE_PARAM, QUERY_PARAM, REVIEW_PARAM, SORT_PARAM, 'applicant']) next.delete(key);
  return next;
}

export function overviewParams(params: URLSearchParams): URLSearchParams {
  return withoutViewState(params);
}

export function boardParams(params: URLSearchParams): URLSearchParams {
  const next = withoutViewState(params);
  next.set(VIEW_PARAM, 'board');
  return next;
}

export function stageParams(params: URLSearchParams, stageId: string): URLSearchParams {
  const next = withoutViewState(params);
  next.set(STAGE_PARAM, stageId);
  return next;
}

/** A card in the shape the applicant panel walks with Previous and Next. */
export function toApplicantRow(card: BoardCard, stages: BoardColumn[]): ApplicantRow {
  const stage = stages.find((candidate) => candidate.id === card.stageId);
  return {
    applicationId: card.applicationId,
    candidateName: card.candidateName,
    email: null,
    appliedAt: card.appliedAt,
    score: card.score,
    scoreStatus: card.scoreStatus,
    reviewStatus: card.reviewStatus,
    currentStage: stage ? { id: stage.id, name: stage.name, type: stage.type } : null,
    hiredAt: card.hiredAt,
  };
}

/** Why a move was refused, in the terms the board reacts to. */
export type MoveFailure =
  /** `stageId` is null when the server didn't name the round. */
  | { kind: 'scorecard'; stageId: string | null }
  | { kind: 'stale'; message: string }
  | { kind: 'error'; message: string };

export function describeMoveError(err: unknown): MoveFailure {
  if (apiErrorCode(err) === 'SCORECARD_REQUIRED') {
    return { kind: 'scorecard', stageId: apiErrorDetails<Partial<ScorecardRequiredDetails>>(err)?.stageId ?? null };
  }
  if (axios.isAxiosError(err) && !err.response) {
    return { kind: 'error', message: "We couldn't reach the server, so the candidate wasn't moved. Try again." };
  }
  if (apiErrorCode(err) === 'CONCURRENT_UPDATE' || (axios.isAxiosError(err) && err.response?.status === 409)) {
    return { kind: 'stale', message: 'Someone else updated this candidate. The latest board is showing.' };
  }
  return { kind: 'error', message: apiErrorMessage(err, "The candidate couldn't be moved. Try again.") };
}

/** Turns a failed board load into words a recruiter can act on; 404 means "not yours to see". */
export function describeBoardError(err: unknown): { message: string; noAccess: boolean } {
  if (axios.isAxiosError(err) && !err.response) {
    return { message: "We couldn't reach the server. Check your connection and try again.", noAccess: false };
  }
  const status = axios.isAxiosError(err) ? err.response?.status : undefined;
  if (status === 403 || status === 404) {
    return {
      message: "This job isn't available to you. Pick another one, or ask a recruiter to add you to its hiring team.",
      noAccess: true,
    };
  }
  return { message: 'Something went wrong loading the pipeline. Try again in a moment.', noAccess: false };
}
