// The records list: rows grouped by month and the totals strip (app/(tabs)/records.tsx).
import type { CircuitRecord } from '@/circuit/storage';
import type { Journal } from '@/storage/journal';

export type RecordRow = Journal | CircuitRecord;
const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Local time of day, e.g. 07:05. */
export const clock = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const weekday = (ms: number) => weekdays[new Date(ms).getDay()];
/** Hours and minutes for a total, e.g. 12:05. */
export const hours = (ms: number) => `${Math.floor(ms / 3_600_000)}:${pad(Math.floor(ms / 60_000) % 60)}`;
const monthOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}년 ${d.getMonth() + 1}월`; };

/** Newest month first, each month newest first: the rows arrive sorted, so a month is a run of rows. */
export function byMonth<T extends Pick<RecordRow, 'started_utc_ms'>>(rows: readonly T[]) {
  const sections: { title: string; data: T[] }[] = [];
  for (const row of rows) {
    const title = monthOf(row.started_utc_ms);
    const last = sections.at(-1);
    if (last?.title === title) last.data.push(row);
    else sections.push({ title, data: [row] });
  }
  return sections;
}

/** Totals for the rows on screen. Distance comes from road journals only; circuits keep no road distance. */
export function totals(rows: readonly RecordRow[]) {
  let meters = 0, ms = 0;
  for (const row of rows) {
    ms += row.elapsed_ms;
    if ('courseName' in row) meters += row.distance_m;
  }
  return { count: rows.length, meters, ms };
}
