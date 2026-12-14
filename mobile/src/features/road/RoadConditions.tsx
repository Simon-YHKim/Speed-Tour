import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { fetchCourseWeather, WeatherError, type CourseWeather } from '@/adapters/weather';
import { getCourseRoad } from '@/data/road';
import { limitRange } from '@/domain/road/limits';
import { surfaceHint } from '@/domain/road/surface';
import { localClock } from '@/domain/sun/copy';
import type { Coordinate } from '@/geo/nearby';
import { readRoadAutoCheck } from '@/storage/roadSettings';
import { color, minTarget, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';
import { Fact, s } from '@/winding/WindingPage';

type WeatherState = { status: 'idle' | 'loading' } | { status: 'ready'; weather: CourseWeather } |
  { status: 'error'; error: unknown };

export function RoadConditions({ courseId, point, children }: {
  courseId: string; point?: Coordinate; children?: ReactNode;
}) {
  const limit = limitRange(getCourseRoad(courseId));
  const value = !limit ? '자료 없음' : `${limit.min === limit.max ? limit.min : `${limit.min}–${limit.max}`} km/h`;

  return <View style={s.panel}>
    <Text accessibilityRole="header" style={s.name}>도로 상황</Text>
    <Fact label="제한속도(자료)" value={value} />
    {point && <WeatherBlock key={`${courseId}:${point.lat},${point.lon}`} lat={point.lat} lon={point.lon} />}
    {children}
    <CatalogOption label="도로·날씨 자료 출처" onPress={() => router.push({ pathname: '/sources', params: { section: 'road' } })} />
  </View>;
}

function WeatherBlock({ lat, lon }: Coordinate) {
  const [state, setState] = useState<WeatherState>({ status: 'idle' });
  const checked = useRef(false);
  const load = useCallback(async () => {
    checked.current = true;
    setState({ status: 'loading' });
    try {
      setState({ status: 'ready', weather: await fetchCourseWeather({ lat, lon }) });
    } catch (error) {
      if (error instanceof WeatherError && error.kind === 'paused') {
        // Left the app mid-request: nothing failed, so offer the button again and let auto-check retry on return.
        checked.current = false;
        setState({ status: 'idle' });
        return;
      }
      setState({ status: 'error', error });
    }
  }, [lat, lon]);

  useFocusEffect(useCallback(() => {
    if (checked.current) return;
    let focused = true;
    // Read on every focus until a lookup starts, so turning auto-check on in Settings applies on the way back.
    readRoadAutoCheck().then(enabled => {
      if (!focused || checked.current) return;
      if (enabled) void load();
    }).catch(() => {
      // Keep manual lookup available if the preference cannot be read.
    });
    return () => { focused = false; };
  }, [load]));

  return <View accessibilityLiveRegion="polite" style={styles.weather}>
    {state.status === 'idle' && <>
      <CatalogOption label="날씨 확인" onPress={() => void load()} />
      <Text style={s.caption}>코스 진입점 좌표만 보내요. 내 위치는 보내지 않아요.</Text>
    </>}
    {state.status === 'loading' && <Text style={s.caption}>날씨를 받는 중…</Text>}
    {state.status === 'ready' && <WeatherForecast weather={state.weather} />}
    {state.status === 'error' && <>
      <Text accessibilityRole="alert" style={s.body}>날씨를 받지 못했어요. 네트워크를 확인해 주세요.</Text>
      {state.error instanceof WeatherError && state.error.kind !== 'offline' &&
        <Text style={s.caption}>{weatherErrorDetail(state.error)}</Text>}
      <CatalogOption label="날씨 다시 확인" onPress={() => void load()} />
    </>}
  </View>;
}

function WeatherForecast({ weather }: { weather: CourseWeather }) {
  const { tone, line } = surfaceHint(weather);
  return <>
    <Text style={[s.name, tone !== 'neutral' && { color: color.winding }]}>{line}</Text>
    <Text style={s.caption}>{`기온 ${weather.airTemperatureC}°C (지상 2 m 예보)`}</Text>
    <Text style={s.caption}>{`예보 ${localClock(Date.parse(weather.updatedAt))} 발표`}</Text>
    <Pressable accessibilityRole="link" style={styles.license}
      onPress={() => void Linking.openURL('https://creativecommons.org/licenses/by/4.0/').catch(() => {})}>
      <Text style={styles.credit}>Based on data from MET Norway (CC BY 4.0)</Text>
    </Pressable>
  </>;
}

function weatherErrorDetail(error: WeatherError) {
  switch (error.kind) {
    case 'timeout': return '날씨 응답 시간이 초과됐어요.';
    case 'http': return `날씨 서비스에서 오류를 보냈어요 (${error.status}).`;
    case 'payload': return '받은 예보를 읽을 수 없어요.';
    case 'storage': return '이 기기에 저장한 예보를 읽거나 쓸 수 없어요.';
    case 'offline': case 'paused': return null;
  }
}

const styles = StyleSheet.create({
  weather: { gap: space.xs },
  license: { minHeight: minTarget, justifyContent: 'center' },
  credit: { ...s.caption, color: color.shared, textDecorationLine: 'underline' },
});
