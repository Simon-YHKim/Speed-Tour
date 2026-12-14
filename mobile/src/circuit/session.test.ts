import { beforeEach, expect, it, jest } from '@jest/globals';
import * as gps from '@/adapters/location';
import { trackFor } from '@/archive/catalog';
import { CircuitSession } from './session';
import { saveCircuit } from './storage';

jest.mock('@/adapters/location', () => ({
  foreground: jest.fn(), tickNow: jest.fn(), watchDrive: jest.fn(),
}));
jest.mock('@/profile/store', () => ({ bindSessionVehicle: async () => {} }));
jest.mock('./storage', () => ({ beginCircuit: async () => {}, saveCircuit: jest.fn() }));
const track = trackFor('KR-INJE', 'KR-INJE::full')!;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(gps.tickNow).mockReturnValue(0);
  jest.mocked(gps.foreground).mockReturnValue(true);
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
  expect(second).toBe(finishing);
  jest.mocked(gps.tickNow).mockReturnValue(11000);
  controller.update();
  controller.resume();
  expect(saveCircuit).toHaveBeenCalledTimes(1);
  expect(gps.watchDrive).not.toHaveBeenCalled();
  await controller.finish();
  expect(saveCircuit).toHaveBeenLastCalledWith(expect.objectContaining({ elapsed: 5000, finished: true }));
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
