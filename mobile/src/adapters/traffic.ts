import type { LinkSpeed } from '@/domain/road/traffic';

import { forgetMemberCredential, memberCredential } from './member';
import { RelayError, relayRequest } from './relay';

export type TrafficErrorKind = 'not_configured' | 'not_registered' | 'suspended' | 'offline' | 'timeout' |
  'quota' | 'member_quota' | 'upstream' | 'bad_response';

export class TrafficError extends Error {
  constructor(readonly kind: TrafficErrorKind) {
    super(`traffic ${kind}`);
  }
}

/** Live speeds on a course's links. Sends only the course ID and this member's token. */
export async function fetchLinkSpeeds(courseId: string): Promise<LinkSpeed[]> {
  const found = await memberCredential();
  if (found === 'not_configured') throw new TrafficError('not_configured');
  if (!found) throw new TrafficError('not_registered');
  let response;
  try {
    response = await relayRequest(found.endpoint, '/v1/traffic/' + encodeURIComponent(courseId), {
      headers: { Authorization: 'Bearer ' + found.credential },
    });
  } catch (error) {
    throw new TrafficError(error instanceof RelayError ? error.kind : 'offline');
  }
  const { ok, status, payload } = response;
  if (status === 401) {
    await forgetMemberCredential(found.endpoint, found.credential);
    throw new TrafficError('not_registered');
  }
  if (status === 403) throw new TrafficError('suspended');
  if (status === 429) throw new TrafficError(payload?.error === 'member_quota' ? 'member_quota' : 'quota');
  if (status === 504) throw new TrafficError('timeout');
  if (!ok) throw new TrafficError(payload?.error === 'bad_response' ? 'bad_response' : 'upstream');
  if (!Array.isArray(payload?.readings) || !payload.readings.every(isLinkSpeed)) throw new TrafficError('bad_response');
  return payload.readings;
}

function isLinkSpeed(value: unknown): value is LinkSpeed {
  if (value === null || typeof value !== 'object') return false;
  const { linkId, speedKmh, createdAt } = value as Partial<LinkSpeed>;
  return typeof linkId === 'string' && /^\d{10}$/.test(linkId) && typeof speedKmh === 'number' &&
    Number.isFinite(speedKmh) && speedKmh >= 0 && (createdAt === null || typeof createdAt === 'string');
}
