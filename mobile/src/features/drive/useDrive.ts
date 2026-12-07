import { router } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { drive, type Phase } from './controller';

/** The failure text of a save, so only a failed save relabels its button to a retry. */
export const saveFailed = '저장에 실패했어요. 다시 저장해 주세요.';

/** After a resume, go where the journal actually is: back to the HUD, or to its result
 * when it was closed elsewhere. Any other phase stays on the current screen. */
export function followResume(phase: Phase) {
  const row = drive.getSnapshot().row;
  if (phase === 'live') router.replace('/drive');
  else if (phase === 'done' && row) router.replace({ pathname: '/drive/result/[sessionId]', params: { sessionId: row.session_id } });
}

export function useDrive() {
  return useSyncExternalStore(drive.subscribe, drive.getSnapshot, drive.getSnapshot);
}

export function useDriveAction() {
  const lock = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function run(action: () => Promise<void>, failure: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch { if (mounted.current) setError(failure); }
    finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { run, busy, error };
}

export function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
