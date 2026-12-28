import { api } from './client';
import type { Overview } from './types';

/**
 * The figures on the Overview page.
 *
 * <p>One request for all of them, so they describe the same moment. The server
 * narrows them to what the signed-in member may see and hides names under
 * blind mode; nothing here filters.</p>
 */
export const overviewApi = {
  async get(signal?: AbortSignal): Promise<Overview> {
    const { data } = await api.get<Overview>('/overview', { signal });
    return data;
  },
};
