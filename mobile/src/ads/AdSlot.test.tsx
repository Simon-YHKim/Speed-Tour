import { usePathname } from 'expo-router';
import { act } from 'react';
import { Text } from 'react-native';
import { createRoot } from 'test-renderer';
import { Storage } from 'expo-sqlite/kv-store';
import { writeConsent } from '@/telemetry/consent';
import { monetization } from '@/telemetry/flags';
import { AdSlot } from './AdSlot';
import { adProviders } from './providers';

jest.mock('expo-router', () => ({ usePathname: jest.fn() }));
jest.mock('expo-sqlite/kv-store', () => ({ Storage: { getItemAsync: jest.fn(), setItemAsync: jest.fn() } }));

afterEach(() => {
  monetization.ads = false;
  delete adProviders.Banner;
});

it('renders nothing in the default build', async () => {
  const root = createRoot();
  await act(async () => root.render(<AdSlot placement="records" />));
  expect(root.container.queryAll(() => true)).toHaveLength(0);
  await act(async () => root.unmount());
});

it('shows a registered banner only on its matching route and while ad consent is on', async () => {
  const root = createRoot();
  monetization.ads = true;
  adProviders.Banner = function TestBanner() { return <Text accessibilityLabel="Test banner" />; };
  jest.mocked(usePathname).mockReturnValue('/records');
  jest.mocked(Storage.getItemAsync).mockResolvedValue(null);
  jest.mocked(Storage.setItemAsync).mockResolvedValue(undefined);
  const render = (placement: 'records' | 'sources') => act(async () => root.render(<AdSlot placement={placement} />));
  const banners = () => root.container.queryAll(node => node.props.accessibilityLabel === 'Test banner');

  await render('records');
  expect(banners()).toHaveLength(0);
  await act(async () => writeConsent({ ads: true }));
  expect(banners()).toHaveLength(1);
  await render('sources');
  expect(banners()).toHaveLength(0);
  jest.mocked(usePathname).mockReturnValue('/drive');
  await render('records');
  expect(banners()).toHaveLength(0);
  jest.mocked(usePathname).mockReturnValue('/records');
  await act(async () => writeConsent({ ads: false }));
  await render('records');
  expect(banners()).toHaveLength(0);
  await act(async () => root.unmount());
});
