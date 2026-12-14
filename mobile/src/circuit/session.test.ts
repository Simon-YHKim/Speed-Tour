import { beforeEach, expect, it, jest } from '@jest/globals';
import * as gps from '@/adapters/location';
import { trackFor } from '@/archive/catalog';
import { CircuitSession } from './session';
import { beginCircuit, saveCircuit } from './storage';

jest.mock('@/adapters/location', () => ({
  foreground: jest.fn(), tickNow: jest.fn(), watchDrive: jest.fn(),
}));
jest.mock('@/profile/store', () => ({ bindSessionVehicle: async () => {} }));
jest.mock('./storage', () => ({ beginCircuit: jest.fn(), saveCircuit: jest.fn() }));
const track = trackFor('KR-INJE', 'KR-INJE::full')!;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(gps.tickNow).mockReturnValue(0);
  jest.mocked(gps.foreground).mockReturnValue(true);
  jest.mocked(beginCircuit).mockResolvedValue(undefined);
  jest.mocked(saveCircuit).mockResolvedValue(undefined);
});

it('freezes the terminal timestamp across retries and prevents concurrent finish or resume', async () => {
  const controller = new CircuitSession(track, true);
  await controller.start();
  controller.run.recorder.apply({ op: 'validForwardCross', t: 1000 });
  jest.mocked(gps.tickNow).mockReturnValue(5000);
  jest.mocked(saveCircuit).mockRejectedValueOnce(new Error('disk full'));
  const finishing = controller.finish();
  const second = controller.finish();
  await expect(finishing).rejects.toThrow();
  const firstEnd = controller.endedAt;
  expect(firstEnd).not.toBeNull();
  expect(second).toBe(finishing);
  jest.mocked(gps.tickNow).mockReturnValue(11000);
  controller.update();
  controller.resume();
  expect(saveCircuit).toHaveBeenCalledTimes(1);
  expect(gps.watchDrive).not.toHaveBeenCalled();
  await controller.finish();
  expect(controller.endedAt).toBe(firstEnd);
  expect(saveCircuit).toHaveBeenLastCalledWith(expect.objectContaining({ id: controller.id, elapsed: 5000, finished: true }));
  expect(controller.run.recorder.laps).toHaveLength(1);
});

it('losing foreground invalidates a lap even before the UI listener runs', async () => {
  const controller = new CircuitSession(track, true);
  await controller.start();
  controller.run.recorder.apply({ op: 'validForwardCross', t: 1000 });
  jest.mocked(gps.tickNow).mockReturnValue(2000);
  jest.mocked(gps.foreground).mockReturnValue(false);
  controller.update();
  expect(controller.run.recorder.laps[0]?.reason).toBe('INTERRUPTED');
  expect(controller.paused).toBe(true);
});

it('shares an in-flight start, permits a failed start to be retried, and binds just one successful session', async () => {
  const session = new CircuitSession(track, false);
  jest.mocked(beginCircuit).mockRejectedValueOnce(new Error('busy'));
  await expect(session.start()).rejects.toThrow('busy');
  await Promise.all([session.start(), session.start()]);
  await session.start();
  expect(beginCircuit).toHaveBeenCalledTimes(2);
});

it('a failed periodic write leaves the confirmed time alone and retries at the next interval', async () => {
  const session = new CircuitSession(track, false);
  await session.start();
  const initial = session.lastSavedAt;
  jest.mocked(saveCircuit).mockRejectedValueOnce(new Error('disk full'));
  jest.mocked(gps.tickNow).mockReturnValue(5000);
  session.update();
  await Promise.resolve();
  expect(session.failed).toBe(true);
  expect(session.lastSavedAt).toBe(initial);
  jest.mocked(gps.tickNow).mockReturnValue(10000);
  session.update();
  await Promise.resolve();
  expect(saveCircuit).toHaveBeenCalledTimes(2);
  expect(session.lastSavedAt).toBe(initial + 10000);
  expect(session.failed).toBe(false);
});
