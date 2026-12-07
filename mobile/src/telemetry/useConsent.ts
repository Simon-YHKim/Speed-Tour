import { useEffect, useSyncExternalStore } from 'react';
import { getConsent, readConsent, subscribeConsent } from './consent';

export function useConsent() {
  const consent = useSyncExternalStore(subscribeConsent, getConsent, getConsent);
  useEffect(() => { void readConsent().catch(() => {}); }, []);
  return consent;
}
