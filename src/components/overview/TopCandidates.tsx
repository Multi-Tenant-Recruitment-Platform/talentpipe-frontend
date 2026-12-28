import { CheckCircleOutlined, HourglassOutlined } from '@ant-design/icons';
import type { OverviewTopCandidate } from '../../api/types';
import { matchBand } from '../../dashboard/applicants';
import { formatRelativeTime } from '../../utils/format';
import { ScoreBadge } from '../applicants/ApplicantsTable';
import { EmptyState } from '../dashboard/EmptyState';
import { PersonLine, PersonList } from './PersonLine';

/** The best matches still waiting for a decision, across every job the member sees. */
export function TopCandidates({
  candidates,
  awaitingReview,
}: Readonly<{ candidates: OverviewTopCandidate[]; awaitingReview: number }>) {
  if (candidates.length === 0) {
    return awaitingReview > 0 ? (
      <EmptyState
        icon={HourglassOutlined}
        title="No match scores yet"
        description="Applicants are waiting, and their scores appear once the AI has read their CV and the job."
      />
    ) : (
      <EmptyState
        icon={CheckCircleOutlined}
        title="No candidates to compare"
        description="The best matches among applicants waiting for a decision appear here."
      />
    );
  }
  return (
    <PersonList ordered>
      {candidates.map(({ person, score, thresholds, appliedAt }) => (
        <PersonLine
          key={person.applicationId}
          person={person}
          detail={`${person.jobTitle} · Applied ${formatRelativeTime(appliedAt)}`}
          aside={
            <>
              <ScoreBadge
                row={{ score, scoreStatus: 'SCORED', reviewStatus: 'PENDING_SCREENING' }}
                thresholds={thresholds}
              />
              <span className="mt-0.5 block text-caption text-slate-500">{matchBand(score, thresholds)}</span>
            </>
          }
        />
      ))}
    </PersonList>
  );
}
