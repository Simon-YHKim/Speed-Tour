import { getDatabase } from './database';

export async function readTracePreference() {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ trace_enabled: number }>(
    'SELECT trace_enabled FROM preferences WHERE singleton = 1',
  );
  if (!row) throw new Error('궤적 보관 설정을 찾을 수 없어요.');
  return row.trace_enabled === 1;
}

export async function writeTracePreference(enabled: boolean) {
  const db = await getDatabase();
  const result = await db.runAsync('UPDATE preferences SET trace_enabled = ? WHERE singleton = 1', enabled ? 1 : 0);
  if (result.changes !== 1) throw new Error('궤적 보관 설정을 저장할 수 없어요.');
}
