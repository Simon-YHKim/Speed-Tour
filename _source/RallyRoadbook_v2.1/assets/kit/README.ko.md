# Roadbook 2.0 · UI 벡터 키트

gallery.html은 모든 부품을 확인하는 오프라인 도감이다. 검색창에서 한국어 이름이나 영문 ID로 아이콘을 찾을 수 있다. 63개 기능 아이콘, 26개 HUD·조작 부품, 3개 브랜드 부품으로 구성했다. screen-bindings.json은 32개 화면별 권장 부품 ID를 제공한다.

## 폴더와 크기

| 경로 | 적용 |
| --- | --- |
| svg/icons/ | 32 × 32의 편집 가능한 기능 아이콘. 24~32 논리 픽셀을 권장한다. |
| svg/hud/ | HUD 패널, 지도 마커, 배너, 버튼, 포커스 링, 경로 범례. 부품별 원본 크기는 manifest에서 읽는다. |
| svg/brand/ | 직접 그린 심벌, 워드마크, 가로 결합형. 글자 외곽선은 SVG 경로여서 글꼴 설치가 필요 없다. |
| png/ | SVG와 같은 계층에 1x, @2x, @3x 투명 PNG. 원본의 외곽 투명 여백을 유지한다. |
| registry.ts | React Native Metro용 정적 자산 레지스트리. 각 항목은 기본 PNG를 참조하고 밀도는 Metro가 선택한다. |
| colors.json | 바탕·본문·카테고리·선택·비활성 색상의 기준값. |
| manifest.json | ID·한국어 이름·역할·원본 치수·SVG와 밀도별 PNG 경로. 지도 앵커와 텍스트 내부 여백도 포함한다. |

## 화면 조립

- 서킷과 와인딩은 모양·이름·색을 함께 쓴다. 서킷은 청록색 폐곡선과 circuit, 와인딩은 주황색 S곡선과 winding을 짝짓는다. 앱 내부 공통 선택에는 노란색을 쓴다.
- 패널·버튼·미니맵은 종횡비를 유지하고 contentRect 안에 네이티브 텍스트를 얹는다. 가변 길이 버튼은 SVG 치수와 꺾인 모서리를 유지해 레이아웃에서 늘린다. 텍스트, 시간, 속도, GPS, 계측선 데이터는 각 화면의 상태에서 가져온다.
- anchor는 좌상단과 같은 원점을 쓰는 논리 픽셀 [x,y]다. 지도 SDK가 0~1 정규화 앵커를 요구하면 각각 원본 너비·높이로 나눈다. 차량은 vehicle-circuit 또는 vehicle-winding의 중심을 회전축으로 삼는다. 진행각 0도는 북쪽이다. 저속·탐색 중 방향이 불명확하면 마지막 신뢰 방향을 유지하거나 방향 없음으로 표시한다.
- pin-entry는 일반 차량 방문 진입점, pin-exit은 진출점, pin-track-gate는 계측선 중앙이다. 스마트폰 사용자를 서킷으로 길안내할 때는 방문 진입점 좌표를 전달한다. 실제 기준선 양 끝과 방향은 검증된 레이아웃 데이터에서 읽는다.
- sample-track-line, sample-road-line은 범례 예시다. 주행 미니맵에는 선택된 물리 코스 형상과 실측 위치를 쓴다. 앱 내 경로가 없을 때는 자료 상태를 표시한다.
- button-focus는 포커스나 게임패드 선택 시 컨트롤의 바깥에 얹는다. 버튼의 접근성 이름과 터치 영역은 네이티브 컨트롤이 제공한다. 같은 이름의 텍스트가 함께 있는 장식 아이콘은 화면 낭독에서 숨긴다.
- toast-nearby는 앱이 보이는 동안의 배너다. 시스템 알림은 각 OS 알림 템플릿과 해당 플랫폼의 단색 알림 자산을 쓴다.
- 실제 랩·와인딩 주행 UI는 정차 전용 조작과 읽기 전용 상태를 구분한다. 게임 화면의 선택 효과는 홈·브리핑에서만 쓴다.

## 코딩 예시

    import { Image, Pressable, Text } from "react-native";
    import { kit } from "./assets/kit/registry";

    <Pressable accessibilityRole="button" accessibilityLabel="서킷 선택" onPress={openCircuits}>
      <Image source={kit.circuit} style={{ width: 32, height: 32 }} accessible={false} />
      <Text>서킷</Text>
    </Pressable>

## 재생성

Python 3으로 tools/build.py를 실행하면 SVG, 색상, 매니페스트, 레지스트리가 갱신된다. sharp를 사용할 수 있는 Node 환경에서 node tools/render.cjs를 실행하면 3가지 밀도의 PNG를 만든다. python3 tools/guide.py로 화면별 부품 표와 오프라인 도감을 갱신한다. 제작 기준일은 2026년 12월 7일이다. 심벌·글자 윤곽·아이콘·부품 외곽선은 이 앱을 위해 작성했다.
