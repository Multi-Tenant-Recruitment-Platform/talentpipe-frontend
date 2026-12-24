import { semanticMatchOf, TONE_CLASS } from '../../dashboard/applicants';

const pill = 'inline-flex whitespace-nowrap rounded-pill px-2.5 py-0.5 text-caption';

/** The list's Semantic Match cell: a small percentage tag, or a dash when there is none. */
export function SemanticMatchTag({ semanticMatch }: Readonly<{ semanticMatch: number | null | undefined }>) {
  const match = semanticMatchOf(semanticMatch, null);
  if (match.kind !== 'match') {
    return (
      <span className="text-slate-500">
        <span aria-hidden="true">–</span>
        <span className="sr-only">No Semantic Match yet</span>
      </span>
    );
  }
  return (
    <span className={`${pill} font-semibold tabular-nums ${TONE_CLASS.highlight}`}>
      <span className="sr-only">Semantic Match </span>
      {match.percent}%
    </span>
  );
}

/**
 * The Semantic Match beside the overall score in the applicant panel, with a
 * line saying what it means.
 *
 * <p>It is shown apart from the AI score on purpose: it says how close the CV
 * reads to the vacancy, not whether the applicant passed a threshold, so it
 * never takes the score's green, amber or red.</p>
 */
export function SemanticMatchSummary({
  semanticMatch,
  overallScore,
}: Readonly<{ semanticMatch: number | null | undefined; overallScore: number | null }>) {
  const match = semanticMatchOf(semanticMatch, overallScore);
  return (
    <section aria-label="Semantic Match" className="flex w-full flex-col items-start gap-1.5 sm:w-48">
      <span className="text-small font-semibold text-slate-800">Semantic Match</span>
      {match.kind === 'match' && (
        <>
          <span className={`${pill} font-semibold tabular-nums ${TONE_CLASS.highlight}`}>{match.percent}%</span>
          <p className="m-0 text-caption text-slate-500">
            How closely the CV’s meaning fits the vacancy, even where the wording differs.
          </p>
        </>
      )}
      {match.kind === 'rubricOnly' && (
        <>
          <span className={`${pill} font-medium ${TONE_CLASS.neutral}`}>Rubric only (vector pending)</span>
          <p className="m-0 text-caption text-slate-500">
            Scored on the vacancy’s criteria alone. The match hasn’t been worked out yet.
          </p>
        </>
      )}
      {match.kind === 'notScored' && (
        <p className="m-0 text-caption text-slate-500">
          <span aria-hidden="true">–</span>{' '}
          None yet: this application hasn’t been scored.
        </p>
      )}
    </section>
  );
}
