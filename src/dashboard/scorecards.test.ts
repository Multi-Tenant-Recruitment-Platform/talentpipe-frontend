import { describe, expect, it } from 'vitest';
import {
  MAX_CRITERIA,
  SCORECARD_REQUIRED_MESSAGE,
  SCORE_OUT_OF,
  criteriaLabel,
  criterionKey,
  repeatedNameIndexes,
  scorecardStatus,
  toCriteriaRequest,
} from './scorecards';

describe('scorecard rules', () => {
  it('holds 1 to 20 criteria, each scored out of 10', () => {
    expect(MAX_CRITERIA).toBe(20);
    expect(SCORE_OUT_OF).toBe(10);
  });

  it('uses the agreed words when a round has no scorecard', () => {
    expect(SCORECARD_REQUIRED_MESSAGE).toBe(
      'The scorecard for this interview has not been defined yet; please define it before advancing candidates to the interview stage.',
    );
  });
});

describe('repeated names', () => {
  it('ignore case and the spaces around a name', () => {
    expect(criterionKey('  Problem Solving ')).toBe('problem solving');
    expect(criterionKey(undefined)).toBe('');
  });

  it('are marked on each repeat, not on the first use', () => {
    expect(
      repeatedNameIndexes([
        { name: 'Communication' },
        { name: 'Teamwork' },
        { name: ' communication ' },
        { name: 'COMMUNICATION' },
      ]),
    ).toEqual([2, 3]);
  });

  it('never count blank or missing names, which are missing rather than repeated', () => {
    expect(repeatedNameIndexes([{ name: '' }, { name: '  ' }, null, undefined, { name: 'Teamwork' }])).toEqual([]);
  });
});

describe('what the editor sends', () => {
  it('trims names, leaves blank guidance out, and keeps the order shown', () => {
    expect(
      toCriteriaRequest([
        { name: '  Teamwork ', guidance: '  Works well with others ' },
        { name: 'Communication', guidance: '   ' },
        { name: 'Ownership' },
      ]),
    ).toEqual([
      { name: 'Teamwork', guidance: 'Works well with others' },
      { name: 'Communication' },
      { name: 'Ownership' },
    ]);
  });
});

describe('the job page status', () => {
  it('reads Defined or Missing', () => {
    expect(scorecardStatus({ defined: true })).toBe('Defined');
    expect(scorecardStatus({ defined: false })).toBe('Missing');
  });

  it('counts criteria in words', () => {
    expect(criteriaLabel(1)).toBe('1 criterion');
    expect(criteriaLabel(4)).toBe('4 criteria');
  });
});
