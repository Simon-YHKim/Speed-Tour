import { DeviceMotion } from 'expo-sensors';
import { watchMotion } from './motion';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

jest.mock('expo-sensors', () => ({
  DeviceMotion: { isAvailableAsync: jest.fn(), addListener: jest.fn(), setUpdateInterval: jest.fn() },
}));

it('does not subscribe after a pending availability check is cancelled', async () => {
  jest.mocked(DeviceMotion.isAvailableAsync).mockResolvedValue(true);
  const sub = watchMotion(jest.fn());
  sub.remove();
  await Promise.resolve();
  expect(DeviceMotion.addListener).not.toHaveBeenCalled();
});

it('does not affect GPS on unsupported devices or permission failure', async () => {
  jest.mocked(DeviceMotion.isAvailableAsync).mockRejectedValueOnce(new Error('no sensor'));
  const sub = watchMotion(jest.fn());
  await Promise.resolve();
  sub.remove();
  expect(DeviceMotion.addListener).not.toHaveBeenCalled();
});

it('removes the listener once and ignores deliveries after stop', async () => {
  const remove = jest.fn(), receive = jest.fn();
  jest.mocked(DeviceMotion.isAvailableAsync).mockResolvedValue(true);
  jest.mocked(DeviceMotion.addListener).mockReturnValue({ remove });
  const sub = watchMotion(receive);
  await Promise.resolve();
  const listener = jest.mocked(DeviceMotion.addListener).mock.calls[0][0];
  const frame = {} as Parameters<typeof listener>[0];
  listener(frame);
  sub.remove();
  sub.remove();
  listener(frame);
  expect(remove).toHaveBeenCalledTimes(1);
  expect(receive).toHaveBeenCalledTimes(1);
});
