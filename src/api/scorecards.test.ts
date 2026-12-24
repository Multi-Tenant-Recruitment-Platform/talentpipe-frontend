import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/http';
import { scorecardsApi } from './scorecards';

/** The scorecard calls as the backend sees them: paths, the body, and what comes back. */
describe('scorecardsApi', () => {
  it('lists a vacancy’s interview rounds', async () => {
    server.use(
      http.get('*/jobs/job%201/scorecards', () =>
        HttpResponse.json([{ stageId: 's-1', stageName: 'Technical', position: 2, defined: false, criterionCount: 0 }]),
      ),
    );

    await expect(scorecardsApi.list('job 1')).resolves.toEqual([
      { stageId: 's-1', stageName: 'Technical', position: 2, defined: false, criterionCount: 0 },
    ]);
  });

  it('reads one round’s scorecard', async () => {
    server.use(
      http.get('*/jobs/job-1/stages/s-1/scorecard', () =>
        HttpResponse.json({ stageId: 's-1', stageName: 'Technical', maxScore: 10, criteria: [], updatedAt: null }),
      ),
    );

    await expect(scorecardsApi.get('job-1', 's-1')).resolves.toMatchObject({ maxScore: 10, criteria: [] });
  });

  it('replaces a round’s scorecard with the criteria in order', async () => {
    let sent: unknown = null;
    server.use(
      http.put('*/jobs/job-1/stages/s-1/scorecard', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ stageId: 's-1', stageName: 'Technical', maxScore: 10, criteria: [], updatedAt: null });
      }),
    );

    await scorecardsApi.save('job-1', 's-1', [{ name: 'Teamwork' }, { name: 'Ownership', guidance: 'Owns outcomes' }]);

    expect(sent).toEqual({ criteria: [{ name: 'Teamwork' }, { name: 'Ownership', guidance: 'Owns outcomes' }] });
  });
});
