const msPerSecond = 1000;

export function formatDuration(ms: number | null | undefined) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  const seconds = Math.round(ms / msPerSecond);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return [h && `${h}시간`, m && `${m}분`, s && `${s}초`].filter(Boolean).join(' ') || '0초';
}

export function roundDriveTimes({ moving_ms, stopped_ms, unknown_ms }: {
  moving_ms: number; stopped_ms: number; unknown_ms: number;
}) {
  const components = [moving_ms, stopped_ms, unknown_ms];
  const whole = components.map(ms => Math.floor(ms / msPerSecond));
  const elapsed = Math.round((moving_ms + stopped_ms + unknown_ms) / msPerSecond);
  let remaining = elapsed - whole.reduce((sum, seconds) => sum + seconds, 0);
  // Give the leftover seconds to the largest fractional parts. Ties keep moving/stopped/unknown order.
  const ranked = components.map((ms, index) => ({ index, remainder: ms % msPerSecond }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of ranked) {
    if (remaining <= 0) break;
    whole[index]++;
    remaining--;
  }
  return { elapsed, moving: whole[0], stopped: whole[1], unknown: whole[2] };
}
