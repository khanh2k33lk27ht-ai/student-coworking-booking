import { CONFIG } from '../../../contracts/domain.js';
import { request } from './api.js';

export async function listSpaces(signal) {
  const spaces = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await request('adminListSpaces', {
      query: { page, limit: CONFIG.MAX_PAGE_LIMIT }, signal
    });
    spaces.push(...data);
    if (!data.length || meta.page * meta.limit >= meta.total) return spaces;
  }
}
