import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { Readable } from 'node:stream';

import { createItsProvider, trafficCourses } from './its-provider.mjs';
import { openLocalDatabase } from './local-d1.mjs';
import { newInviteCode, normalizeInvite, sha256 } from './shared.mjs';
import { createSqlStore, createTrafficRelay } from './traffic-relay.mjs';

// Local run of the relay that Cloudflare Workers serves (server/worker.mjs), on loopback only.
const statePath = resolve(process.env.ITS_STATE_DB ?? 'server/.local/traffic.sqlite');
mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
const db = openLocalDatabase(statePath);

if (process.argv[2] === '--create-invite') {
  // For local testing without the admin page. The code is shown once, in this terminal only.
  const code = newInviteCode();
  const now = Date.now();
  await db.prepare('INSERT INTO invites (code_hash, memo, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(normalizeInvite(code)), 'local', now, now + 7 * 86_400_000).run();
  db.close();
  console.log(`Invite code (valid 7 days): ${code}`);
} else {
  const port = Number(process.env.ITS_PORT ?? 8765);
  const relay = createTrafficRelay({
    store: createSqlStore(db), courses: trafficCourses(), queryIts: createItsProvider(process.env.ITS_API_KEY),
  });
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000, maxHeaderSize: 8_192 }, async (req, res) => {
    const headers = new Headers();
    for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const response = await relay.handle(new Request(`http://127.0.0.1${req.url}`, {
      method: req.method, headers, body: hasBody ? Readable.toWeb(req) : undefined, duplex: 'half',
    }));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  });
  server.listen(port, '127.0.0.1', () => console.log(`ITS relay listening on loopback port ${port}`));
}
