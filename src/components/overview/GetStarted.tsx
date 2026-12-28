import { CheckCircleFilled, SolutionOutlined } from '@ant-design/icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { pipelineTemplatesApi } from '../../api/pipelineTemplates';
import { useCan } from '../../auth/useCan';
import { Card } from '../dashboard/Card';
import { EmptyState } from '../dashboard/EmptyState';
import { Button } from '../ui/Button';

/** Whether the workspace has a pipeline template; false until known, and if it can't be read. */
function useHasTemplate(enabled: boolean): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    pipelineTemplatesApi
      .list()
      .then((templates) => live && setHas(templates.length > 0))
      // The step then stays open, which is only a repeated suggestion.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled]);
  return has;
}

/**
 * What a company with no job yet sees instead of a page of zeros: the steps
 * that lead to a first applicant, only those this member's role may take, with
 * the finished ones ticked off.
 */
export function GetStarted({ hasTeam, onInvite }: Readonly<{ hasTeam: boolean; onInvite: () => void }>) {
  const allow = useCan();
  const mayShapePipeline = allow('templates.manage');
  const hasTemplate = useHasTemplate(mayShapePipeline);

  const steps: { title: string; text: string; done: boolean; action: ReactNode }[] = [];
  if (mayShapePipeline) {
    steps.push({
      title: 'Create a hiring pipeline',
      text: 'The stages every applicant goes through. Each job is built from one.',
      done: hasTemplate,
      action: <Link to="/dashboard/pipeline-templates/new" className="font-semibold">Create a pipeline</Link>,
    });
  }
  if (allow('jobs.manage')) {
    steps.push({
      title: 'Post your first job',
      text: 'Once it is published, candidates can find it and apply.',
      done: false,
      action: <Link to="/dashboard/jobs/new" className="font-semibold">Post your first job</Link>,
    });
  }
  if (allow('team.invite')) {
    steps.push({
      title: 'Invite your hiring team',
      text: 'Recruiters and interviewers see the jobs they work on.',
      done: hasTeam,
      action: (
        <Button variant="secondary" onClick={onInvite}>
          Invite your team
        </Button>
      ),
    });
  }

  if (steps.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={SolutionOutlined}
          title="No jobs yet"
          description="When your team posts a job, its applicants and progress appear here."
        />
      </Card>
    );
  }
  return (
    <Card title="Get started" subtitle="Your hiring figures appear here once the first job is posted">
      <ol className="m-0 list-none divide-y divide-slate-100 p-0">
        {steps.map(({ title, text, done, action }, index) => (
          <li key={title} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-center gap-4">
              <span
                aria-hidden
                className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full font-semibold ${
                  done ? 'bg-success-bg text-success-text' : 'bg-primary-50 text-primary-700'
                }`}
              >
                {done ? <CheckCircleFilled /> : index + 1}
              </span>
              <div className="min-w-0">
                <p className="m-0 font-semibold text-slate-900">{title}</p>
                <p className="m-0 mt-0.5 text-small text-slate-500">{text}</p>
              </div>
            </div>
            {done ? <span className="text-small font-medium text-success-text">Done</span> : action}
          </li>
        ))}
      </ol>
    </Card>
  );
}
