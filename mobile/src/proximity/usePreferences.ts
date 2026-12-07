import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { registrationStatus, subscribeStatus } from '@/adapters/geofence';
import { readPermissions, type PermissionState } from '@/adapters/proximityPermissions';
import { readPreferences, type Preferences } from '@/storage/proximity';

export function usePreferences() {
  const [values, setValues] = useState<Preferences | null>(null);
  const [permissions, setPermissions] = useState<PermissionState | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const generation = useRef(0);
  const status = useSyncExternalStore(subscribeStatus, registrationStatus, registrationStatus);
  const reload = useCallback(async () => {
    const run = ++generation.current;
    try {
      const [p, os] = await Promise.all([readPreferences(), readPermissions()]);
      if (run === generation.current) { setValues(p); setPermissions(os); }
    } catch { if (run === generation.current) setMessage('권한과 설정을 읽을 수 없어요.'); }
  }, []);
  useFocusEffect(useCallback(() => {
    void reload();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void reload(); });
    return () => { generation.current++; sub.remove(); };
  }, [reload]));
  async function act(work: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try { await work(); }
    catch { setMessage('변경을 완료하지 못했어요. 현재 상태를 확인하고 다시 시도해 주세요.'); }
    finally { await reload(); lock.current = false; setBusy(false); }
  }
  return { values, permissions, status, message, busy, act };
}
