import { sendJson } from '../server/shared.mjs';
import { createAdminApi } from './admin-api.mjs';

// Cloudflare Workers entry for the admin page (admin/wrangler.jsonc): a separate Worker from the relay,
// with its own address and its own secret ADMIN_KEY, on the same D1 database. Static files in public/
// are served by Workers assets; only /api/* reaches this code.
export default {
  async fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    let api;
    try {
      api = createAdminApi({ db: env.DB, adminKey: env.ADMIN_KEY });
    } catch {
      return sendJson(503, { error: 'unavailable' }, { 'X-Content-Type-Options': 'nosniff' });
    }
    return api.handle(request);
  },
};
