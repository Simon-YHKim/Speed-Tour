import { createItsProvider, trafficCourses } from './its-provider.mjs';
import { createSqlStore, createTrafficRelay } from './traffic-relay.mjs';

// Cloudflare Workers entry (server/wrangler.jsonc). Secrets: ITS_API_KEY and ITS_DEVICE_PAIRING_CODE.
// Only the course table lives at module scope; bindings and secrets are read per request.
const courses = trafficCourses();

export default {
  async fetch(request, env) {
    let relay;
    try {
      relay = createTrafficRelay({
        store: createSqlStore(env.DB), pairingCode: env.ITS_DEVICE_PAIRING_CODE, courses,
        monthlyLimit: Number(env.ITS_MONTHLY_LIMIT ?? 100), queryIts: createItsProvider(env.ITS_API_KEY),
      });
    } catch {
      // A missing secret or binding: say nothing about which one.
      return new Response(JSON.stringify({ error: 'unavailable' }), {
        status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    return relay.handle(request);
  },
};
