import { createItsProvider, trafficCourses } from './its-provider.mjs';
import { createSqlStore, createTrafficRelay } from './traffic-relay.mjs';
import { sendJson } from './shared.mjs';

// Cloudflare Workers entry for the member-facing relay (server/wrangler.jsonc). Secret: ITS_API_KEY.
// The admin page is a separate Worker (admin/); this one has no admin routes.
// Only the course table lives at module scope; bindings and secrets are read per request.
const courses = trafficCourses();

export default {
  async fetch(request, env) {
    let relay;
    try {
      relay = createTrafficRelay({
        store: createSqlStore(env.DB), courses, queryIts: createItsProvider(env.ITS_API_KEY),
      });
    } catch {
      // A missing secret or binding: say nothing about which one.
      return sendJson(503, { error: 'unavailable' });
    }
    return relay.handle(request);
  },
};
