import { MotionWindow, type Frame } from './motion';

function frame(ms: number, yaw = 15, acceleration = -1, tilt = false): Frame {
  const up = tilt ? { x: 9.81, y: 0 } : { x: 0, y: 9.81 };
  return {
    acceleration: { x: 0, y: 0, z: -acceleration, timestamp: ms / 1000 },
    accelerationIncludingGravity: { x: -up.x, y: -up.y, z: -acceleration, timestamp: ms / 1000 },
    rotationRate: { alpha: tilt ? -yaw : 0, beta: tilt ? 0 : -yaw, gamma: 0, timestamp: ms / 1000 },
  };
}

it.each([false, true])('measures signed yaw and projected acceleration on an upright mount, landscape %s', landscape => {
  const motion = new MotionWindow();
  for (let ms = 0; ms <= 3000; ms += 50) motion.push(frame(ms, 15, -1, landscape), ms + 10000);
  const result = motion.read(12000, 13000);
  expect(result?.yaw).toBeCloseTo(15);
  expect(result?.acceleration).toBeCloseTo(-1);
  expect(motion.read(13000, 14000)).toBeNull();
});

it('loses confidence after a tilt, a gap, stale axes or a missing sensor', () => {
  const motion = new MotionWindow();
  for (let ms = 0; ms <= 2000; ms += 50) motion.push(frame(ms), ms);
  motion.push(frame(2050, 0, 0, true), 2050);
  expect(motion.read(1050, 2050)).toBeNull();
  for (let ms = 2100; ms <= 4300; ms += 50) motion.push(frame(ms), ms);
  expect(motion.read(3300, 4300)).not.toBeNull();
  motion.push({ ...frame(4350), acceleration: null }, 4350);
  expect(motion.read(3350, 4350)).toBeNull();
  motion.push(frame(6000), 6000);
  expect(motion.read(5000, 6000)).toBeNull();
  motion.push({ ...frame(6050), acceleration: frame(4000).acceleration }, 6050);
  expect(motion.read(5050, 6050)).toBeNull();
});
