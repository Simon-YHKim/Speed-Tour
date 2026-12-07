import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

type Query<T> = { status: 'loading' | 'error' } | { status: 'ready'; data: T };

export function useJournalQuery<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ load: typeof load; attempt: number; snapshot: Query<T> }>();
  const reload = useCallback(() => setAttempt(n => n + 1), []);
  useFocusEffect(useCallback(() => {
    let active = true;
    function publish(snapshot: Query<T>) {
      if (active) setResult({ load, attempt, snapshot });
    }
    async function read() {
      publish({ status: 'loading' });
      try {
        publish({ status: 'ready', data: await load() });
      } catch {
        publish({ status: 'error' });
      }
    }
    void read();
    return () => { active = false; };
  }, [load, attempt]));
  const snapshot: Query<T> = result?.load === load && result.attempt === attempt ? result.snapshot : { status: 'loading' };
  return { snapshot, reload };
}
