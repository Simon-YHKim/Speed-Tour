import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { createItsProvider, trafficCourses } from './its-provider.mjs';
import { createTrafficRelay, openTrafficState } from './traffic-relay.mjs';

const statePath = resolve(process.env.ITS_STATE_DB ?? 'server/.local/traffic.sqlite');
mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
const db = openTrafficState(statePath);

if (process.argv[2] === '--revoke-device') {
  db.exec('UPDATE devices SET active = 0 WHERE active = 1');
  db.close();
  console.log('Device revoked. Use a new pairing code for the next registration.');
} else {
  const port = Number(process.env.ITS_PORT ?? 8765);
  const server = createTrafficRelay({
    db, pairingCode: process.env.ITS_DEVICE_PAIRING_CODE, courses: trafficCourses(),
    monthlyLimit: Number(process.env.ITS_MONTHLY_LIMIT ?? 100), queryIts: createItsProvider(process.env.ITS_API_KEY),
  });
  server.listen(port, '127.0.0.1', () => console.log(`ITS relay listening on loopback port ${port}`));
}
