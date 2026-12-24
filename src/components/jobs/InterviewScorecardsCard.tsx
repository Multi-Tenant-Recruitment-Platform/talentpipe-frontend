import { CheckCircleOutlined, EditOutlined, PlusOutlined, WarningOutlined } from '@ant-design/icons';
import { Card, Flex, Skeleton, Typography } from 'antd';
import { useState } from 'react';
import type { JobVacancyResponse, ScorecardSummary } from '../../api/types';
import { useCan } from '../../auth/useCan';
import { criteriaLabel, scorecardStatus } from '../../dashboard/scorecards';
import { useJobScorecards } from '../../dashboard/useJobScorecards';
import { space } from '../../theme/tokens';
import { Badge } from '../dashboard/Badge';
import { ScorecardEditor } from '../scorecards/ScorecardEditor';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

function Round({
  round,
  canEdit,
  onEdit,
}: Readonly<{ round: ScorecardSummary; canEdit: boolean; onEdit: (round: ScorecardSummary) => void }>) {
  const status = scorecardStatus(round);
  return (
    <li className="flex items-start justify-between gap-3">
      <span className="min-w-0">
        <span className="block truncate text-small font-medium text-slate-900">{round.stageName}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <Badge tone={round.defined ? 'success' : 'warning'}>
            {round.defined ? <CheckCircleOutlined aria-hidden /> : <WarningOutlined aria-hidden />} {status}
          </Badge>
          {round.defined && <span className="text-caption text-slate-500">{criteriaLabel(round.criterionCount)}</span>}
        </span>
      </span>
      {canEdit && (
        <Button
          size="sm"
          variant={round.defined ? 'ghost' : 'secondary'}
          icon={round.defined ? <EditOutlined aria-hidden /> : <PlusOutlined aria-hidden />}
          aria-label={`${round.defined ? 'Edit' : 'Define'} the scorecard for ${round.stageName}`}
          onClick={() => onEdit(round)}
        >
          {round.defined ? 'Edit' : 'Define'}
        </Button>
      )}
    </li>
  );
}

/**
 * Whether each interview round of this vacancy has its scorecard ("Defined"
 * or "Missing"). Nobody can be moved into a round until it does, so this is
 * where a recruiter sees what still needs doing before interviews start.
 *
 * <p>Opens the same {@link ScorecardEditor} as the pipeline board. Whoever
 * manages vacancies or schedules interviews may edit, until the vacancy is
 * archived.</p>
 */
export function InterviewScorecardsCard({ vacancy }: Readonly<{ vacancy: JobVacancyResponse }>) {
  const allow = useCan();
  const { rounds, loading, error, retry, markSaved } = useJobScorecards(vacancy.id);
  const [editing, setEditing] = useState<ScorecardSummary | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const canEdit = allow('scorecards.manage') && vacancy.status !== 'ARCHIVED';

  // A vacancy with no interview rounds has nothing to score.
  if (!loading && !error && rounds?.length === 0) {
    return null;
  }

  const missing = rounds?.filter((round) => !round.defined).length ?? 0;

  let body;
  if (loading) {
    body = <Skeleton active paragraph={{ rows: 2 }} />;
  } else if (error || !rounds) {
    body = (
      <Flex vertical gap={8} align="flex-start">
        <Typography.Text type="secondary" className="text-small">
          {error}
        </Typography.Text>
        <Button size="sm" variant="secondary" onClick={retry}>
          Try again
        </Button>
      </Flex>
    );
  } else {
    body = (
      <>
        <ul className="m-0 flex list-none flex-col gap-4 p-0" aria-label="Interview rounds">
          {rounds.map((round) => (
            <Round
              key={round.stageId}
              round={round}
              canEdit={canEdit}
              onEdit={(chosen) => {
                setSaved(null);
                setEditing(chosen);
              }}
            />
          ))}
        </ul>
        <p className="m-0 mt-4 rounded-lg bg-canvas px-3 py-2.5 text-caption text-slate-600">
          {missing > 0
            ? 'Candidates can only move into an interview round once its scorecard is defined.'
            : 'Every interview round has its scorecard. Each criterion is scored out of 10.'}
        </p>
      </>
    );
  }

  return (
    <Card styles={{ body: { padding: space[3] } }}>
      <h2 className="tp-legend m-0 mb-4">Interview scorecards</h2>
      {saved && (
        <Alert tone="success" role="status" className="mb-4" onDismiss={() => setSaved(null)}>
          Scorecard saved for <strong>{saved}</strong>.
        </Alert>
      )}
      {body}

      {editing && (
        <ScorecardEditor
          key={editing.stageId}
          open
          jobId={vacancy.id}
          stageId={editing.stageId}
          stageName={editing.stageName}
          onClose={() => setEditing(null)}
          onSaved={(scorecard) => {
            markSaved(editing.stageId, scorecard.criteria.length);
            setSaved(editing.stageName);
            setEditing(null);
          }}
        />
      )}
    </Card>
  );
}
