import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { describeMoveError } from '../dashboard/pipelineBoard';
import { server } from '../test/http';
import { pipelineBoardApi } from './pipelineBoard';

/**
 * The board API's contract (S8-BE3.1), over real HTTP calls. The answers below
 * were copied from the backend's `GET /jobs/{id}/board` and
 * `PATCH /applications/{id}/stage`, so a change on either side shows here.
 */

const JOB = '48598ba3-58ba-486b-b1ff-ce88d506cee6';
const APPLICATION = 'c8b829d6-2b1d-4d15-9fca-9d54e3a54555';
const SCREENING = '1d089b56-8f5f-4e2c-b4a8-dd0c12997042';
const INTERVIEW = '89117b37-45dc-493c-92bd-94543b3f0267';

const BOARD = {
  jobId: JOB,
  blind: false,
  thresholds: { auto: 75, manual: 50, fromPipeline: true },
  lastChangedAt: '2026-12-24T11:27:48.361113Z',
  stages: [
    { id: SCREENING, name: 'Recruiter screen', type: 'SCREENING', position: 1, count: 1, scorecardDefined: null },
    { id: INTERVIEW, name: 'Technical interview', type: 'INTERVIEW', position: 2, count: 0, scorecardDefined: false },
  ],
  cards: [
    {
      applicationId: APPLICATION,
      candidateName: 'Tharushi Perera',
      score: 73,
      scoreStatus: 'SCORED',
      reviewStatus: 'MANUAL_REVIEW',
      status: 'APPLIED',
      appliedAt: '2026-12-23T10:27:45.989073Z',
      stageId: SCREENING,
      version: 2,
      stageEnteredAt: '2026-12-24T11:27:46.653085Z',
    },
  ],
  inactiveCount: 0,
};

describe('pipeline board API', () => {
  it('reads a board, asking for the rejected and withdrawn too', async () => {
    let asked = '';
    server.use(
      http.get('*/api/v1/jobs/:id/board', ({ request }) => {
        asked = request.url;
        return HttpResponse.json(BOARD);
      }),
    );
    await expect(pipelineBoardApi.board(JOB, { includeInactive: true })).resolves.toEqual(BOARD);
    expect(new URL(asked).pathname).toMatch(new RegExp(`/jobs/${JOB}/board$`));
    expect(new URL(asked).searchParams.get('includeInactive')).toBe('true');
  });

  it('reads the interview rounds of a vacancy', async () => {
    const rounds = [{ stageId: INTERVIEW, stageName: 'Technical interview', position: 2, defined: true, criterionCount: 3 }];
    server.use(http.get(`*/api/v1/jobs/${JOB}/scorecards`, () => HttpResponse.json(rounds)));
    await expect(pipelineBoardApi.scorecards(JOB)).resolves.toEqual(rounds);
  });

  it('moves with the stage and the version on the board', async () => {
    let sent: unknown;
    server.use(
      http.patch(`*/api/v1/applications/${APPLICATION}/stage`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ application: { id: APPLICATION, version: 3 }, currentStageId: INTERVIEW });
      }),
    );
    const review = await pipelineBoardApi.move(APPLICATION, INTERVIEW, 2);
    expect(sent).toEqual({ stageId: INTERVIEW, version: 2 });
    expect(review).toMatchObject({ application: { version: 3 }, currentStageId: INTERVIEW });
  });

  it('reads the server’s refusals: no scorecard, and someone else was first', async () => {
    const refuse = (status: number, body: object) =>
      server.use(http.patch('*/api/v1/applications/:id/stage', () => HttpResponse.json({ status, ...body }, { status })));
    const failure = () => pipelineBoardApi.move(APPLICATION, INTERVIEW, 2).then(() => null, describeMoveError);

    refuse(422, { code: 'SCORECARD_REQUIRED', message: 'Not defined yet.', details: { stageId: INTERVIEW } });
    await expect(failure()).resolves.toEqual({ kind: 'scorecard', stageId: INTERVIEW });

    refuse(409, { code: 'CONCURRENT_UPDATE', message: 'Someone else updated this applicant.' });
    await expect(failure()).resolves.toMatchObject({ kind: 'stale' });
  });
});
