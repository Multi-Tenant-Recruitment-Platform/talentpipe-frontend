import { useEffect, useState } from 'react';
import { jobsApi } from '../api/jobs';
import type { JobStageResponse } from '../api/types';

/**
 * The job's own pipeline, as it was saved from its template: what the board
 * itself doesn't say — the template's name and each interview round's benchmark.
 */
export interface JobPipelineInfo {
  jobId: string;
  /** Null for a vacancy older than templates, or once its template was deleted. */
  templateId: string | null;
  /** The template's name when the job was created; frozen. */
  templateName: string | null;
  /** The saved stages, in pipeline order, with each interview round's benchmark. */
  stages: JobStageResponse[];
}

/**
 * Loads the job's saved pipeline once per job, for the details the pipeline
 * flow shows beside the board's counts.
 *
 * <p>Extra detail only: while it loads, or if it can't be read, this is null
 * and the board works exactly as without it.</p>
 */
export function useJobPipeline(jobId: string): JobPipelineInfo | null {
  const [info, setInfo] = useState<JobPipelineInfo | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const vacancy = await jobsApi.get(jobId);
        // Older responses leave the stage snapshots out; they are read on their own then.
        const stages = vacancy.stages ?? (await jobsApi.stages(jobId));
        if (active) {
          setInfo({
            jobId,
            templateId: vacancy.pipelineTemplateId ?? null,
            templateName: vacancy.pipelineTemplateName ?? null,
            stages: [...stages].sort((a, b) => a.position - b.position),
          });
        }
      } catch {
        // The board stands without it.
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [jobId]);

  // A different job never shows the last job's details while its own load.
  return info?.jobId === jobId ? info : null;
}
