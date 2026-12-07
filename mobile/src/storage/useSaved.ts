import { useEffect, useMemo, useRef, useState } from 'react';

import { StorageError } from './database';
import { getTripVenue, listSaved, type SavedVenue, setSaved, setTripVenue, subscribeSaved } from './saved';

type Snapshot = {
  rows: SavedVenue[];
  tripId: string | null;
  status: 'loading' | 'ready' | 'error';
  error?: string;
};

export function useSaved() {
  const [snapshot, setSnapshot] = useState<Snapshot>({ rows: [], tripId: null, status: 'loading' });
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState('');
  const writing = useRef(false);
  const savedIds = useMemo(() => new Set(snapshot.rows.map((row) => row.venue_id)), [snapshot.rows]);

  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      setSnapshot((previous) => ({ ...previous, status: 'loading', error: undefined }));
      try {
        const [rows, tripId] = await Promise.all([listSaved(), getTripVenue()]);
        if (current === request) setSnapshot({ rows, tripId, status: 'ready' });
      } catch (error) {
        if (current !== request) return;
        setSnapshot((previous) => ({ ...previous, status: 'error',
          error: error instanceof StorageError ? error.message : '저장한 코스와 목적지를 불러올 수 없어요.',
        }));
      }
    }
    const unsubscribe = subscribeSaved(refresh);
    void refresh();
    return () => { unsubscribe(); request++; };
  }, [retry]);

  async function write(operation: () => Promise<void>, message: string) {
    if (writing.current || snapshot.status !== 'ready') return;
    writing.current = true;
    setBusy(true);
    setWriteError('');
    try {
      await operation();
    } catch (error) {
      setWriteError(error instanceof StorageError ? error.message : message);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return {
    ...snapshot, savedIds, writeError,
    canEdit: snapshot.status === 'ready' && !busy,
    retry: () => setRetry((count) => count + 1),
    save: (id: string, on: boolean) => write(() => setSaved(id, on), '코스 저장을 변경하지 못했어요. 다시 시도해 주세요.'),
    chooseTrip: (id: string | null) => write(() => setTripVenue(id), '목적지를 변경하지 못했어요. 다시 시도해 주세요.'),
  };
}
