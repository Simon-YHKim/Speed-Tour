type SurfaceForecast = { airTemperatureC: number; precipitationMm: number; symbol: string };
type SurfaceHint = { tone: 'warning' | 'caution' | 'neutral'; line: string };

export function surfaceHint({ airTemperatureC, precipitationMm, symbol }: SurfaceForecast): SurfaceHint {
  if (symbol.includes('snow') || symbol.includes('sleet')) {
    return { tone: 'warning', line: '눈 예보 · 미끄러울 수 있어요' };
  }
  const rain = symbol.includes('rain');
  // Near freezing any wet sign counts; a rain symbol whose amount rounds to 0 mm is still rain.
  if (airTemperatureC <= 1 && (precipitationMm > 0 || rain)) {
    return { tone: 'warning', line: '비·눈 예보와 낮은 기온 · 결빙 위험' };
  }
  if (precipitationMm >= 0.1 || rain) {
    return { tone: 'caution', line: '비 예보 · 노면이 젖어 있을 수 있어요' };
  }
  if (airTemperatureC <= 0) return { tone: 'warning', line: '영하 · 그늘·다리 위 결빙 가능' };
  if (airTemperatureC <= 3) return { tone: 'caution', line: '영상 3도 이하 · 그늘에서 결빙 가능' };
  return { tone: 'neutral', line: '비 예보 없음' };
}
