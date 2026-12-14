type Axis = { x: number; y: number; z: number; timestamp: number };
export type Frame = {
  acceleration: Axis | null;
  accelerationIncludingGravity: Axis;
  rotationRate: { alpha: number; beta: number; gamma: number; timestamp: number } | null;
};
export type Motion = { yaw: number; acceleration: number };
type Reading = Motion & { at: number };

/**
 * Expo SDK 58 Android DeviceMotion. X/Y/Z rates are alpha/beta/gamma in deg/s.
 * The Android module reports linear acceleration minus gravity in the combined
 * vector. Project onto local up, never assume the phone's Z axis is vertical.
 * The screen must face the cabin, approximately perpendicular to travel.
 */
export class MotionWindow {
  private samples: Reading[] = [];
  private up: number[] | null = null;
  private origin = 0;
  private stableAt = 0;

  reset() {
    this.samples = [];
    this.up = null;
  }

  push(frame: Frame, tick: number) {
    const a = frame.acceleration, g = frame.accelerationIncludingGravity, r = frame.rotationRate;
    if (!a || !g || !r || ![tick, a.x, a.y, a.z, a.timestamp, g.x, g.y, g.z, g.timestamp,
      r.alpha, r.beta, r.gamma, r.timestamp].every(Number.isFinite) ||
      Math.max(Math.abs(a.timestamp - r.timestamp), Math.abs(g.timestamp - r.timestamp)) > 0.15) {
      this.reset();
      return;
    }
    const nativeMs = r.timestamp * 1000;
    if (!this.up) this.origin = tick - nativeMs;
    const at = nativeMs + this.origin;
    const last = this.samples.at(-1);
    if (last && at === last.at) return;
    if ((last && (at < last.at || at - last.at > 250)) || Math.abs(tick - at) > 250) {
      this.reset();
      return;
    }
    const vertical = [a.x - g.x, a.y - g.y, a.z - g.z];
    const norm = Math.hypot(...vertical);
    const [x, y, z] = vertical.map(v => v / norm);
    const rate = r.alpha * x + r.beta * y + r.gamma * z;
    const tiltRate = Math.sqrt(Math.max(0, r.alpha ** 2 + r.beta ** 2 + r.gamma ** 2 - rate ** 2));
    if (norm < 8 || norm > 11.5 || Math.abs(z) > 0.85 || tiltRate > 35 || Math.abs(rate) > 95 ||
      (this.up && x * this.up[0] + y * this.up[1] + z * this.up[2] < Math.cos(Math.PI / 12))) {
      this.reset();
      return;
    }
    if (!this.up) {
      this.up = [x, y, z];
      this.stableAt = at + 800;
    }
    // Forward is the horizontal component of -Z. Only use its sign when GPS agrees.
    const longitudinal = (z * (x * a.x + y * a.y + z * a.z) - a.z) / Math.sqrt(1 - z * z);
    this.samples.push({ at, yaw: -rate, acceleration: longitudinal });
    while (this.samples.length > 160 || at - this.samples[0].at > 6500) this.samples.shift();
  }

  read(start: number, end: number): Motion | null {
    if (start < this.stableAt || end <= start || end - start > 3000) return null;
    let covered = 0, yaw = 0, change = 0;
    for (let i = 1; i < this.samples.length; i++) {
      const a = this.samples[i - 1], b = this.samples[i];
      const ms = Math.min(end, b.at) - Math.max(start, a.at);
      if (ms <= 0) continue;
      covered += ms;
      yaw += (a.yaw + b.yaw) * ms / 2000;
      change += (a.acceleration + b.acceleration) * ms / 2;
    }
    return covered >= (end - start) * 0.85 ? { yaw, acceleration: change / covered } : null;
  }
}
