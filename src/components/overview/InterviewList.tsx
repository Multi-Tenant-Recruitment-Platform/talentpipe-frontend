import { CommentOutlined, WarningOutlined } from '@ant-design/icons';
import { useState } from 'react';
import type { OverviewInterview } from '../../api/types';
import { daysInStage, formatDaysInStage, STALE_DAYS } from '../../dashboard/pipelineBoard';
import { EmptyState } from '../dashboard/EmptyState';
import { PersonLine, PersonList } from './PersonLine';

/** How long they have been in the round, flagged with an icon and a word once it is too long. */
function Waiting({ since, now }: Readonly<{ since: string; now: number }>) {
  const days = daysInStage({ stageEnteredAt: since }, now) ?? 0;
  if (days >= STALE_DAYS) {
    return (
      <span className="inline-flex items-center gap-1 rounded-pill bg-warning-bg px-2.5 py-0.5 text-caption font-medium text-warning-text">
        <WarningOutlined aria-hidden />
        Waiting {formatDaysInStage(days)}
      </span>
    );
  }
  return <span className="text-small text-slate-600">{days === 0 ? 'Since today' : formatDaysInStage(days)}</span>;
}

/**
 * Who is in an interview round now, the member's own rounds first. Not a
 * schedule: interview dates are not stored, and the card says so rather than
 * leave people looking for them.
 */
export function InterviewList({
  interviews,
  total,
}: Readonly<{ interviews: OverviewInterview[]; total: number }>) {
  const [now] = useState(() => Date.now());
  if (interviews.length === 0) {
    return (
      <EmptyState
        icon={CommentOutlined}
        title="Nobody is in an interview round"
        description="Applicants you send to interview appear here, with who interviews them and how long they have waited."
      />
    );
  }
  return (
    <>
      <PersonList>
        {interviews.map(({ person, stageName, interviewers, yours, since }) => (
          <PersonLine
            key={person.applicationId}
            person={person}
            after={
              yours && (
                <span className="ml-2 inline-block rounded-pill bg-primary-50 px-2 py-0.5 text-caption font-medium text-primary-700">
                  Your round
                </span>
              )
            }
            detail={
              <>
                {stageName} · {person.jobTitle}
                <br />
                {interviewers.length > 0 ? `With ${interviewers.join(', ')}` : 'No interviewer chosen yet'}
              </>
            }
            aside={<Waiting since={since} now={now} />}
          />
        ))}
      </PersonList>
      <p className="m-0 mt-4 text-small text-slate-500">
        {total > interviews.length && `Showing ${interviews.length} of ${total}. `}
        Interview dates can&rsquo;t be planned in TalentPipe yet, so this shows the time in the round.
      </p>
    </>
  );
}
