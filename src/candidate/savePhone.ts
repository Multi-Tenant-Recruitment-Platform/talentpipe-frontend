import { candidatesApi } from '../api/candidates';
import type { MyCandidateProfileResponse } from '../api/types';
import { buildCandidatePayload, toCandidateFormState } from './candidateProfile';

/**
 * Adds a phone number to the candidate's profile and returns the profile as
 * now stored.
 *
 * <p>The save replaces the whole profile, so it is read again first: sending
 * back an older copy could undo a change made in another tab, and an old
 * "not in the Talent Pool" would also drop the CV kept there.</p>
 */
export async function savePhone(phone: string): Promise<MyCandidateProfileResponse> {
  const state = toCandidateFormState(await candidatesApi.getMine());
  return candidatesApi.saveMine(buildCandidatePayload({ ...state, values: { ...state.values, phone } }));
}
