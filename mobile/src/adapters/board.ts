import type { Coordinate } from '@/geo/nearby';

import { forgetMemberCredential, memberCredential } from './member';
import { RelayError, relayRequest } from './relay';

/**
 * The course suggestion board on the relay (server/board). Members only, like live traffic: every call
 * carries this device's member token. Posts hold a nickname, never the device or the member id.
 */
export type BoardPost = {
  id: string; city: string; title: string; note: string; points: Coordinate[]; distanceM: number;
  nickname: string; authorKey: string; mine: boolean; createdAt: number;
};
export type ReportReason = 'spam' | 'danger' | 'privacy' | 'other';
export type BoardErrorKind = 'not_configured' | 'not_member' | 'suspended' | 'quota' | 'invalid' | 'not_found' |
  'offline' | 'timeout' | 'upstream' | 'bad_response';

export class BoardError extends Error {
  constructor(readonly kind: BoardErrorKind) {
    super(`board ${kind}`);
  }
}

const isText = (value: unknown): value is string => typeof value === 'string';

function readPoints(value: unknown): Coordinate[] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const points: Coordinate[] = [];
  for (const pair of value) {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(n => typeof n === 'number' && Number.isFinite(n))) return null;
    points.push({ lat: pair[0], lon: pair[1] });
  }
  return points;
}

export function readPost(value: unknown): BoardPost {
  const post = value as Record<string, unknown> | null;
  const points = readPoints(post?.points);
  if (!post || !isText(post.id) || !isText(post.city) || !isText(post.title) || !isText(post.note) || !points ||
      typeof post.distanceM !== 'number' || !isText(post.nickname) || !isText(post.authorKey) ||
      typeof post.mine !== 'boolean' || typeof post.createdAt !== 'number') throw new BoardError('bad_response');
  return {
    id: post.id, city: post.city, title: post.title, note: post.note, points, distanceM: post.distanceM,
    nickname: post.nickname, authorKey: post.authorKey, mine: post.mine, createdAt: post.createdAt,
  };
}

async function call(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object) {
  const found = await memberCredential();
  if (found === 'not_configured') throw new BoardError('not_configured');
  if (!found) throw new BoardError('not_member');
  let response;
  try {
    response = await relayRequest(found.endpoint, path, {
      method, headers: { Authorization: 'Bearer ' + found.credential, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new BoardError(error instanceof RelayError ? error.kind : 'offline');
  }
  if (response.status === 401) {
    await forgetMemberCredential(found.endpoint, found.credential);
    throw new BoardError('not_member');
  }
  if (response.status === 403) throw new BoardError('suspended');
  if (response.status === 429) throw new BoardError('quota');
  if (response.status === 400 || response.status === 413) throw new BoardError('invalid');
  if (response.status === 404) throw new BoardError('not_found');
  if (!response.ok) throw new BoardError('upstream');
  return response.payload as Record<string, unknown> | null;
}

/** Cities that have at least one visible post, with their counts. */
export async function boardCities() {
  const list = (await call('GET', '/v1/board/cities'))?.cities;
  if (!Array.isArray(list)) throw new BoardError('bad_response');
  return list.map(item => {
    const { city, count } = (item ?? {}) as Record<string, unknown>;
    if (!isText(city) || !Number.isInteger(count)) throw new BoardError('bad_response');
    return { city, count: count as number };
  });
}

/** One page of a city's posts, newest first. Pass `next` from the previous page to read on. */
export async function boardPosts(city: string, before?: string) {
  const query = `?city=${encodeURIComponent(city)}${before ? `&before=${encodeURIComponent(before)}` : ''}`;
  const payload = await call('GET', '/v1/board/posts' + query);
  if (!Array.isArray(payload?.posts) || !(payload.next === null || isText(payload.next))) throw new BoardError('bad_response');
  return { posts: payload.posts.map(readPost), next: payload.next as string | null };
}

export async function boardPost(id: string) {
  return readPost((await call('GET', `/v1/board/posts/${encodeURIComponent(id)}`))?.post);
}

export async function createPost(draft: { city: string; title: string; note: string; points: Coordinate[] }) {
  const payload = await call('POST', '/v1/board/posts', {
    city: draft.city, title: draft.title, note: draft.note, points: draft.points.map(p => [p.lat, p.lon]),
  });
  return readPost(payload?.post);
}

export async function deletePost(id: string) {
  await call('DELETE', `/v1/board/posts/${encodeURIComponent(id)}`);
}

export async function reportPost(id: string, reason: ReportReason) {
  await call('POST', `/v1/board/posts/${encodeURIComponent(id)}/report`, { reason });
}

export const boardErrorMessage: Record<BoardErrorKind, string> = {
  not_configured: '이 빌드에는 게시판 서버가 없어요.',
  not_member: '설정 → 회원에서 초대 코드로 가입하면 게시판을 볼 수 있어요.',
  suspended: '회원 이용이 정지되어 게시판을 쓸 수 없어요.',
  quota: '오늘은 코스를 더 올릴 수 없어요. 하루 5개까지예요.',
  invalid: '보낸 내용을 서버가 받지 않았어요. 제목과 좌표를 확인해 주세요.',
  not_found: '지워졌거나 숨겨진 글이에요.',
  offline: '서버에 연결하지 못했어요. 네트워크를 확인해 주세요.',
  timeout: '서버 응답이 늦어요. 잠시 뒤 다시 해 주세요.',
  upstream: '서버가 요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.',
  bad_response: '서버 응답을 읽지 못했어요. 앱을 업데이트해 주세요.',
};
