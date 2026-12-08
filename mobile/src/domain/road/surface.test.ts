import { surfaceHint } from './surface';

test.each([
  ['heavysnow', -1, 2, 'warning', '눈 예보 · 미끄러울 수 있어요'],
  ['lightsleetshowers_day', 4, 0, 'warning', '눈 예보 · 미끄러울 수 있어요'],
  ['rain', 1, 0.01, 'warning', '비·눈 예보와 낮은 기온 · 결빙 위험'],
  ['lightrain', -2, 0, 'warning', '비·눈 예보와 낮은 기온 · 결빙 위험'],
  ['cloudy', 4, 0.1, 'caution', '비 예보 · 노면이 젖어 있을 수 있어요'],
  ['lightrainshowers_day', 4, 0, 'caution', '비 예보 · 노면이 젖어 있을 수 있어요'],
  ['clearsky_day', 0, 0, 'warning', '영하 · 그늘·다리 위 결빙 가능'],
  ['clearsky_day', 3, 0, 'caution', '영상 3도 이하 · 그늘에서 결빙 가능'],
  ['cloudy', 3.1, 0.09, 'neutral', '비 예보 없음'],
])('%s, %s°C and %s mm → %s', (symbol, airTemperatureC, precipitationMm, tone, line) => {
  expect(surfaceHint({ symbol, airTemperatureC, precipitationMm })).toEqual({ tone, line });
});
