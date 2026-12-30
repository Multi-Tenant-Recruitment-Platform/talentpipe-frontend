import { ExperimentOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Card, Tag, Typography } from 'antd';
import type { ApplicantReview } from '../../api/types';
import {
  TONE_CLASS,
  isDemoScore,
  matchBand,
  reviewThresholds,
  scoreTone,
  verdictSentence,
} from '../../dashboard/applicants';
import { space } from '../../theme/tokens';
import { formatRelativeTime } from '../../utils/format';
import { ScoreBandScale } from '../pipelines/ScoreBandBar';
import { Alert } from '../ui/Alert';

/**
 * How closely the CV matches the vacancy: the score on the vacancy's own
 * scale, what it means in words, and where it came from.
 *
 * <p>The score compares the whole CV with the whole vacancy by meaning, so it
 * comes with no reasons per skill — and the card says so, rather than leaving
 * the reader to guess. A score from the local stand-in is labelled as such, so
 * a demo number is never mistaken for an assessment.</p>
 */
export function ApplicantEvaluation({ review }: Readonly<{ review: ApplicantReview }>) {
  const { score } = review;
  const overall = score?.overallScore ?? null;
  const thresholds = reviewThresholds(review);

  return (
    <section aria-labelledby="applicant-evaluation-heading">
      <Card styles={{ body: { padding: space[2.5] } }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Typography.Title level={3} id="applicant-evaluation-heading" className="m-0 text-lead">
            CV match
          </Typography.Title>
          {isDemoScore(score?.modelVersion) && (
            <Tag icon={<ExperimentOutlined aria-hidden />} className="m-0">
              Demo score — not an AI assessment
            </Tag>
          )}
        </div>

        {(review.cvWarning || score?.status === 'UNSUPPORTED_CV') && (
          <div className="mt-4">
            <Alert tone="warning">
              <strong>{review.cvWarning?.label ?? 'Unsupported CV'}:</strong>{' '}
              {review.cvWarning?.message ??
                'No readable text was found in this CV after fallback extraction. This application was not scored and requires manual review.'}
            </Alert>
          </div>
        )}

        {overall !== null && (
          <div className="mt-4">
            <p className="m-0 mb-4 flex flex-wrap items-center gap-3">
              <span className="text-heading font-semibold tabular-nums text-slate-900">
                {overall}
                <span className="text-small font-normal text-slate-500"> / 100</span>
              </span>
              <span
                className={`rounded-pill px-2.5 py-0.5 text-caption font-medium ${TONE_CLASS[scoreTone(overall, thresholds)]}`}
              >
                {matchBand(overall, thresholds)}
              </span>
            </p>
            <ScoreBandScale auto={thresholds.auto} manual={thresholds.manual} score={overall} />
          </div>
        )}

        <p className="m-0 mt-4 flex gap-2 rounded-lg bg-slate-50 p-4 text-small text-slate-700">
          <InfoCircleOutlined aria-hidden className="mt-0.5 shrink-0 text-primary-600" />
          <span>{verdictSentence(review)}</span>
        </p>

        <p className="m-0 mt-3 text-caption text-slate-500">
          The score compares the meaning of the whole CV with the whole vacancy. It is advice to help you prioritise:
          read the CV before you decide.
        </p>
        {overall !== null && score?.modelVersion && (
          <p className="m-0 mt-1 text-caption text-slate-500">
            Model {score.modelVersion}
            {score.scoredAt && (
              <>
                {' · '}
                <time dateTime={score.scoredAt}>{formatRelativeTime(score.scoredAt)}</time>
              </>
            )}
          </p>
        )}
      </Card>
    </section>
  );
}
