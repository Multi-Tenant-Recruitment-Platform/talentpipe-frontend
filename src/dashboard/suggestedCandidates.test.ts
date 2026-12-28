import { describe, expect, it } from 'vitest';
import type { CvJobMatch, CvMatchSource } from '../api/types';
import { matchPercent, MAX_SUGGESTIONS, talentPoolSuggestions } from './suggestedCandidates';

const match = (id: string, source: CvMatchSource, score = 0.8): CvJobMatch => ({
  jobId: 'v-1',
  cvId: id,
  candidateId: `person-${id}`,
  score,
  modelVersion: 'gemini-embedding-001',
  source,
});

describe('talentPoolSuggestions', () => {
  it('leaves out anyone who already applied, keeping the server’s order', () => {
    const matches = [match('a', 'APPLICANT'), match('b', 'TALENT_POOL'), match('c', 'BOTH'), match('d', 'TALENT_POOL')];
    expect(talentPoolSuggestions(matches).map((m) => m.cvId)).toEqual(['b', 'd']);
  });

  it('stops at the most the page lists', () => {
    const many = Array.from({ length: MAX_SUGGESTIONS + 5 }, (_, i) => match(`m${i}`, 'TALENT_POOL'));
    expect(talentPoolSuggestions(many)).toHaveLength(MAX_SUGGESTIONS);
  });
});

describe('matchPercent', () => {
  it('turns a 0–1 similarity into a whole score, held to 0–100', () => {
    expect([0.914, 0.7451, 1.0001, -0.2].map(matchPercent)).toEqual([91, 75, 100, 0]);
  });
});
