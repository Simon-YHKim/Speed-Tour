import { barlowLicense } from '../../assets/mosaic/Barlow_OFL';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import app from '../../app.json';
import { AdSlot } from '@/ads/AdSlot';
import { sourceLabel, summarizeCatalog } from '@/data/catalog';
import winding from '@/data/generated/winding.json';
import { roadDataset } from '@/data/road';
import { catalog, catalogTotals } from '@/archive/catalog';
import { color, font, minTarget, space } from '@/theme';
import { ActionButton } from '@/ui/ActionButton';
import { Eyebrow, Screen, SectionTitle, Title } from '@/ui/Screen';

const summary = summarizeCatalog(winding.venues);
const thin = winding.venues.filter((venue) => venue.entry === null || venue.exit === null);
const sources = Object.entries(summary.bySource)
  .map(([tag, count]) => `${sourceLabel[tag] ?? tag} ${count}곳`)
  .join(' · ');

/** G14 오프라인 자료·앱 정보. Everything here is read from the bundle, so it works offline. */
export default function Sources() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const insets = useSafeAreaInsets();
  const conditions = <>
    <Fold initial={section === 'road'} title="날씨 자료 출처">
      <View style={styles.item}>
        <Text style={styles.itemTitle}>MET Norway Locationforecast</Text>
        <Text style={styles.body}>도로 상황의 날씨</Text>
        <Text style={styles.body}>CC BY 4.0 · NLOD 2.0</Text>
        <Text style={styles.body}>Based on data from MET Norway</Text>
      </View>
    </Fold>

    <Fold initial={section === 'road'} title="도로 자료 출처">
      {roadDataset && <View style={styles.item}>
        <Text style={styles.itemTitle}>국가교통정보센터 전국표준노드링크</Text>
        <Text style={styles.body}>{`주행 리뷰의 제한속도 점선, 교통 확인의 도로 구간 · ${roadDataset.version} 판`}</Text>
        <Text style={styles.body}>공공데이터포털 이용허락범위 제한 없음</Text>
        <Text style={styles.body}>제한속도는 자료값이에요. 현장 표지판이 우선이에요.</Text>
      </View>}
      <View style={styles.item}>
        <Text style={styles.itemTitle}>국가교통정보센터 실시간 교통소통정보</Text>
        <Text style={styles.body}>교통 회원이 직접 조회한 시점의 자료예요. 수집 시각은 브리핑에서 확인하세요.</Text>
        <Text style={styles.body}>공공데이터포털 이용허락범위 제한 없음</Text>
      </View>
    </Fold>
  </>;
  return (
    <Screen title="자료 출처" onBack={() => router.canGoBack() ? router.back() : router.navigate('/settings')}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}>
        <SectionTitle>DATA</SectionTitle>
        <Eyebrow>기기에 저장된 자료</Eyebrow>
        <Title>오프라인 자료·앱 정보</Title>

        <Text style={styles.note}>지도와 코스는 오프라인으로 볼 수 있어요. 최신 날씨와 교통은 인터넷 연결이 필요해요.</Text>
        {section === 'road' && conditions}
        <View style={styles.block}>
          <Row label={app.expo.name} value={app.expo.version} />
          <Row label="카탈로그 판본" value={winding.dataVersion} />
          <Row label="지도 탐색" value={`와인딩 ${summary.total}곳 · 서킷 ${catalogTotals.circuit}곳`} />
          <Row label="아카이브" value={`${catalog.length}개 항목 · 도면 ${catalogTotals.drawings}개`} />
          <Row label="와인딩 일지 후보" value={`${summary.hudCandidates}곳`} />
          <Row label="와인딩 열람 전용" value={`${summary.browseOnly}곳`} />
          <Row label="서킷 HUD" value={`${catalogTotals.trackVenues}곳 · 레이아웃 ${catalogTotals.trackLayouts}개`} />
          <Row label="출처 구분" value={sources} />
        </View>

        <Text style={styles.note}>
          검색과 일지 기록은 오프라인에서도 할 수 있어요.
        </Text>
        <Text style={styles.note}>
          지도에서 잰 길이는 공식 거리와 다를 수 있어요. 자료의 선형은 실시간 통행 허가를 뜻하지 않아요. 현장 통제·일방통행
          정보는 현장에서 확인하세요.
        </Text>

        <Fold title="지도·지리 자료 출처">
          <View style={styles.item}>
            <Text style={styles.itemTitle}>© OpenStreetMap contributors</Text>
            <Text selectable style={styles.url}>https://www.openstreetmap.org/copyright</Text>
            <Text selectable style={styles.url}>인제 피트 레인 · ODbL 1.0 · https://www.openstreetmap.org/way/677355827/history/5</Text>
            <Text style={styles.body}>한국 지도의 도로·지명·물·녹지 · Geofabrik 2026-12-09 스냅샷 · ODbL 1.0</Text>
          </View>
          <View style={styles.item}>
            <Text style={styles.itemTitle}>Natural Earth 1:10m Roads</Text>
            <Text style={styles.body}>한국 상세 지도 범위 밖에서 표시하는 주요 도로 · v5.1.2 · 퍼블릭 도메인</Text>
          </View>
          {winding.licenses.map((license) => (
            <View key={license.name} style={styles.item}>
              <Text style={styles.itemTitle}>{license.name}</Text>
              <Text selectable style={styles.url}>
                {license.url}
              </Text>
              <Text style={styles.body}>{license.notice}</Text>
            </View>
          ))}
        </Fold>

        {section !== 'road' && conditions}

        <Fold title={`자료가 부족한 코스 ${thin.length}곳`}>
          {thin.length === 0 ? (
            <Text style={styles.body}>모든 코스에 진입·진출 지점이 있어요.</Text>
          ) : (
            thin.map((venue) => (
              <Pressable
                key={venue.id}
                accessibilityRole="button"
                accessibilityLabel={`${venue.name}, ${venue.entry ? '진출' : '진입'} 지점 미확인, 브리핑 열기`}
                onPress={() => router.push({ pathname: '/winding/[id]/briefing', params: { id: venue.id } })}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <View style={styles.rowText}>
                  <Text style={styles.itemTitle}>{venue.name}</Text>
                  <Text style={styles.caption}>
                    {venue.region} · {venue.entry ? '진출' : '진입'} 지점 미확인
                  </Text>
                </View>
                <Text style={styles.chevron} accessible={false}>
                  ›
                </Text>
              </Pressable>
            ))
          )}
        </Fold>

        <Fold title="서체·그림·아이콘">
          <View style={styles.item}>
            <Text style={styles.itemTitle}>Barlow Condensed Bold</Text>
            <Text style={styles.body}>영문과 숫자는 Barlow를, 한글은 기기 기본 서체를 써요.</Text>
            <Fold title="SIL Open Font License 1.1">
              <Text selectable style={styles.body}>{barlowLicense}</Text>
            </Fold>
            <Text style={styles.itemTitle}>Season Mosaic</Text>
            <Text style={styles.body}>산길과 차량은 분위기를 전하는 대표 이미지예요. 실제 도로 상태와 내 차량은 직접 확인하세요.</Text>
          </View>
          <View style={styles.item}>
            <Text style={styles.itemTitle}>코스 선택 배경 일러스트 3장</Text>
            <Text style={styles.body}>디자인 키트용으로 새로 만든 분위기 일러스트예요. 실제 방향과 위치는 지리 자료를 따라요.</Text>
          </View>
          <View style={styles.item}>
            <Text style={styles.itemTitle}>원본 디자인 키트 · RallyRoadbook v2.1</Text>
            <Text style={styles.body}>아이콘·핀·버튼·색 토큰.</Text>
          </View>
        </Fold>

        <AdSlot placement="sources" />
        <View style={styles.actions}>
          <ActionButton label="설정으로" variant="secondary" forward={false} onPress={() => router.navigate('/settings')} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.dataRow} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text style={styles.caption}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function Fold({ title, children, initial = false }: { title: string; children: ReactNode; initial?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <View style={styles.fold}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.foldHead, pressed && styles.pressed]}
      >
        <Text style={styles.foldTitle}>{title}</Text>
        <Text style={styles.chevron} accessible={false}>
          {open ? '−' : '+'}
        </Text>
      </Pressable>
      {open && <View style={styles.foldBody}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginHorizontal: space.lg, marginTop: space.lg },
  dataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: space.md,
    minHeight: minTarget,
    borderBottomWidth: 1,
    borderBottomColor: color.line,
  },
  caption: { color: color.mutedText, fontSize: font.secondary },
  value: { color: color.paper, fontSize: font.body, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  note: { color: color.mutedText, fontSize: font.secondary, lineHeight: 22, marginHorizontal: space.lg, marginTop: space.md },
  fold: { marginHorizontal: space.lg, marginTop: space.lg, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  foldHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: minTarget,
    paddingHorizontal: space.md,
  },
  foldTitle: { color: color.paper, fontSize: font.body, fontWeight: '700' },
  foldBody: { paddingHorizontal: space.md, paddingBottom: space.md },
  item: { paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  itemTitle: { color: color.paper, fontSize: font.body, fontWeight: '700' },
  url: { color: color.shared, fontSize: font.secondary, marginTop: space.xs },
  body: { color: color.mutedText, fontSize: font.secondary, lineHeight: 20, marginTop: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTarget,
    paddingVertical: space.sm,
    borderTopWidth: 1,
    borderTopColor: color.line,
  },
  rowText: { flex: 1 },
  chevron: { color: color.shared, fontSize: 22, fontWeight: '700', paddingHorizontal: space.sm },
  pressed: { opacity: 0.7 },
  actions: { flexDirection: 'row', margin: space.lg, marginTop: space.xl },
});
