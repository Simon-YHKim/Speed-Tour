import { usePathname } from 'expo-router';
import { monetization } from '@/telemetry/flags';
import { useConsent } from '@/telemetry/useConsent';
import { adPlacementForPath, type AdPlacement } from './policy';
import { adProviders } from './providers';

function ActiveAdSlot({ placement }: { placement: AdPlacement }) {
  const pathname = usePathname();
  const consent = useConsent();
  const { Banner } = adProviders;
  if (!consent?.ads || adPlacementForPath(pathname) !== placement || !Banner) return null;
  return <Banner placement={placement} />;
}

export function AdSlot({ placement }: { placement: AdPlacement }) {
  return monetization.ads && adProviders.Banner ? <ActiveAdSlot placement={placement} /> : null;
}
