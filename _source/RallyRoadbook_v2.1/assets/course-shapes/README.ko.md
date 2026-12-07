# 코스 실루엣 561종

코스 카드, 레이아웃 선택, 아카이브에서 불러오는 투명 SVG다. 한 파일에는 원자료의 도면 점을 순서대로 이은 선 한 줄이 들어 있다. 어두운 배경에서 사용한다. 모든 변형은 320 × 192 프레임에 동일한 가로세로 비율로 맞췄다.

## 코스 한 개 불러오기

1. 선택한 **레이아웃 key**로 key-to-file.json을 조회한다. 장소 ID만으로는 레이아웃을 식별할 수 없다. 예를 들어 인제 풀 코스는 KR-INJE::full, 북·남 코스는 각각 별도 항목이다.
2. 해당 값은 SVG 상대 경로의 배열이다. 이번 판본은 561개 key가 모두 고유해 각 배열의 길이가 1이다. 같은 key가 여럿인 향후 판본에서는 occurrence와 manifest.json의 label, 출처를 함께 사용한다.
3. 파일 또는 앱 번들에 넣은 SVG를 화면에 표시하고 접근성 이름에 코스명·레이아웃을 붙인다. 브리핑의 출처 보기와 자료 화면에서 해당 SVG의 저작자, 출처, 라이선스 및 변경 이력을 열 수 있게 한다.
4. React Native에서 Metro에 SVG 컴포넌트 변환이 설정되어 있다면 registry.ts를 써서 정적으로 참조할 수 있다. 기본 Expo 설정에서 그대로 import하려면 기존 프로젝트의 SVG 로더를 먼저 확인한다. SVG 파일을 로컬 XML로 읽은 경우에는 react-native-svg의 SvgXml로도 표시할 수 있다.

    const [relativeSvgPath] = keyToFile["KR-INJE::full"];
    // 웹 파일 배포 경로는 assets/course-shapes/ + relativeSvgPath
    // 정적 SVG 컴포넌트 변환을 쓰는 Metro 프로젝트
    const [module] = courseShapes["KR-INJE::full"];
    const Preview = module.default ?? module;

## 데이터 해석

| 항목 | 의미 |
| --- | --- |
| road · 주황 54개 | 원본 type이 ‘실제 도로’인 선형이다. |
| circuit · 청록 64개 | 원본 type이 ‘실제 서킷’인 선형이다. |
| archive · 노랑 443개 | F1 연도별 도면, 역사 코스 복원, 시설 레이아웃, GT 기록·도면의 자료 프리뷰다. 실재 장소를 묘사한 아카이브도 포함한다. |
| physicalCourseKey | 동일 레이아웃의 WGS84 좌표가 모바일 카탈로그에 있을 때만 제공한다. |
| catalogLiveGpsEligible | 모바일 카탈로그의 해당 코스에 설정된 현장 GPS 기능 후보 여부다. 이번 판본 57건이다. 실제 현장 운영, 진입 허가, 랩 계측·개인 베스트 자격은 별도로 판정한다. |
| grantsDrivingOrTimingPermission | 이미지 사용은 주행·계측 권한을 부여하지 않으므로 전부 false다. |
| sourceLayout | 원자료의 c(폐루프), s(자료상 시작점 확인), d(자료상 방향 확인), dir(설명), km(길이), 제공되는 경우 roundTrip(왕복) 필드를 보존했다. 게임 진행 방향이나 도면 시점은 실제 방문 진입점과 다를 수 있다. |

## 북쪽, 좌표, 주행 방향

**실루엣 561개는 모두 도면 공간의 XY**다. 미터·위도·경도·현재 위치로 사용할 수 없다. SVG 변환은 원래 점들에 동일 비율의 확대·축소와 평행이동만 적용한다. 임의로 회전·반전하거나 계측선·진출입점·차량·방향 화살표를 그리지 않았다. 같은 장소의 서로 다른 판본은 개별 도형으로 남겼다.

- **155개 matchedNorthUp**은 같은 key의 WGS84 원본을 평균 위도에서 경도축에 cos 보정, 위도 북쪽을 위로 투영한 뒤, 최대 변을 1,000으로 정규화하고 두 선의 누적 거리상 동일한 1,024개 위치를 대조한 결과다. 최대 허용 오차 1.0 안에서 전부 통과했다. 이번 판본 최대 오차는 0.573이었다. 수치는 정규화된 도면 단위다.
- **406개 sourceOrientationUnverified**는 소스 그림의 방향이 유지된 항목이다. 실제 북쪽의 검증 자료가 없다. 이 상태를 임의 방위각으로 해석하거나 북쪽 화살표를 표시하지 않는다.
- 일반 진입·진출, 차의 위치, 피트와 스타트·피니시는 data/mobile-catalog.json과 별도의 승인된 계측선에서 가져온다. 실제 주행용 지도와 경로 계산은 지리 좌표에서 그린다. sourceLayout의 게임 원본 시작점으로 가상 코스를 실재 지도에 올리지 않는다.

## 편집과 공유

편집할 때는 data/archive-previews.json 원자료와 변경 근거를 보관한다. SVG의 title·desc·metadata에는 레이아웃, 저작자, 추가 출처, 라이선스, 편집 이력이 들어 있다. manifest.json도 같은 정보를 제공한다. SVG 색·경로를 수정할 때는 개별 라이선스를 유지하고 후속 변경 내역을 기록한다.

- GT4 StrategyWiki 유래 **31개**는 원작자 Toivonen의 표시와 **CC BY-SA 4.0**을 유지한다. 이 파생 SVG의 metadata에는 동일한 derivativeLicense 링크가 있다.
- 개별 F1DB 자료의 CC BY 4.0, OpenStreetMap의 ODbL 표시, MIT·CC0에 해당하는 출처는 해당 항목의 rights.credit, rights.src, rights.sources, rights.license에서 확인한다. MIT 저작권·허가 전문과 출처 종합표를 rights 폴더에 동봉했다.
- 2026년 12월 7일자 입력을 기준으로 만들었다. 앱의 기본 벡터 키트와 코스 실루엣은 각각의 권리 정보를 갖는다. 새 도면을 추가할 때는 해당 원저작물의 라이선스와 변환 사실을 그 항목에 기록한다.

## 재생성

코스 자료가 든 data 폴더를 같은 패키지 위치에 두고 Python 3으로 tools/build.py를 실행한다. 고유 key와 원 key의 SHA-256 일부를 조합해 파일명을 결정한다. 동일 key가 반복되면 원래 순서의 접미부와 occurrence를 붙여 기존 항목을 보존한다. key-to-file.json은 항상 배열을 반환한다. 원자료를 갱신해 종전 항목이 사라진 경우에는 빈 출력 폴더에서 다시 만들어 배포한다.
