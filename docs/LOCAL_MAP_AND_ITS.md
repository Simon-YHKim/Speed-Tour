# 지도 홈과 ITS 기기 등록

## 기기 내 지도

첫 실행에서 `시작하기`를 누르면 미승인 전경 위치 권한을 요청하고 지도 홈을 연다. `근접 알림 켜기`를 미리 선택하면 정밀 위치 허용 후 알림, 백그라운드 위치 순서로 필요한 권한을 요청한다. Android 11 이상에서는 백그라운드 위치를 기기 설정에서 사용자가 직접 허용한다. 일반 재실행은 권한 요청 없이 지도 홈을 연다. `현재 위치`로 위치 권한을 다시 요청하거나 `지역 선택`으로 기기 위치 없이 둘러볼 수 있다.

- 와인딩 54곳, 서킷 60곳의 거리는 확인된 진입점 또는 자료상 대표 위치까지의 직선거리다. 화면 밖 장소는 방향 화살표로 보이고, 겹치는 마커를 누르면 장소 목록이 열린다.
- 와인딩 상세와 기존 주행 모드 화면에는 홈에서 접근할 수 있다. 서킷 상세는 위치, 설명, 확인된 진입점과 출처 자료를 보여준다.
- 한국의 상세 지도는 앱에 포함한 SQLite를 조회해 주요 도로·지명·하천과 호수·공원과 숲을 표시한다. 기본 지도 폭은 화면의 짧은 변 기준 38 km이고 확대 16 km에서 동네 도로와 작은 하천을 더 그린다. 축소는 100 km다. OSM이 없는 화면에서는 Natural Earth 주요 도로를 사용한다. 50 km 화살표 계산, 와인딩 선형, 지도 조회는 오프라인으로 작동한다. 이 스냅샷에는 지형 음영·실시간 통제를 포함하지 않는다. [Geofabrik 한국](https://download.geofabrik.de/asia/south-korea/) · [Natural Earth 도로](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/)

한국 지도 데이터는 **© OpenStreetMap contributors**, ODbL 1.0이다. 빌드에 포함하는 [파생 SQLite](../mobile/src/data/generated/korea-osm.db)도 ODbL 1.0으로 제공한다. 외부 배포 시 APK와 같은 판의 파생 DB(또는 동일 DB를 만들 수 있는 방법)를 수신자가 받을 수 있도록 제공한다. [OpenStreetMap 저작권](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

지도를 재생성하려면 [2026-12-09 Geofabrik GeoPackage 스냅샷](https://download.geofabrik.de/asia/south-korea/south-korea-261209-free.gpkg.zip)을 작업트리 밖에 내려받고 압축을 푼 뒤 아래를 실행한다. 원본 ZIP의 SHA-256은 `D03C1FCDA37F50DB611B5AF53D29A44E295CF7322656CC4099CA4294443A56C3`이다. 스냅샷 교체 시 앱의 SQLite 파일 이름과 출처 날짜도 바꿔 이전 기기에서 새 DB를 가져오게 한다.

```powershell
python -m pip install shapely==2.2.0
python tools/build_korea_basemap.py <south-korea.gpkg 경로>
```

Natural Earth 배경을 재생성하려면 v5.1.2의 [`ne_10m_roads.geojson`](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_roads.geojson)을 저장소 밖에 받아 `python tools/build_app_data.py --basemap-source <경로>`를 실행한다. 생성기가 원본 SHA-256을 검사한다. 기본 `python tools/build_app_data.py`는 키트 카탈로그를 갱신하고 기존 지도 데이터를 사용한다.

## ITS 중계

Node.js 24에서 `node --test server/traffic-relay.test.mjs`를 실행하면 가짜 ITS 응답으로 등록, 권한, 호출 한도, 코스 경계 필터링을 확인할 수 있다. 테스트는 실제 ITS 키를 읽거나 실시간 API를 호출하지 않는다.

운영 준비 시 서버 환경에 `ITS_API_KEY`와 암호학적으로 생성한 16바이트의 32자리 소문자 16진수 `ITS_DEVICE_PAIRING_CODE`를 설정한다. 실제 값은 저장소 밖에 둔다. 서버는 저장소 루트에서 `node server/index.mjs`로 시작하며 루프백에만 바인딩한다. 외부에서 접속하는 경우 TLS를 종단하는 프록시와 보호된 영구 SQLite 경로가 필요하다. SQLite와 5분 캐시를 공유하는 단일 프로세스로 운영한다. 프록시는 등록 요청 본문과 `Authorization` 헤더를 로그로 남기지 않는다.

앱의 `EXPO_PUBLIC_ITS_RELAY_URL`에는 중계 주소만 넣는다. Android 개발 빌드에서는 `adb reverse`와 루프백 HTTP로 로컬 확인할 수 있다. 배포 빌드는 HTTPS 주소를 요구한다.

1. 앱에서 **설정 → 도로 정보 → 이 기기 등록**을 열고 운영자가 전달한 일회용 등록 코드를 입력한다.
2. 브리핑에서 **교통 확인**을 누르면 등록된 기기 인증과 코스 ID로 조회한다. 설정 저장이나 지도 열기에서는 교통 요청을 보내지 않는다.
3. 기기 분실이나 교체 시 같은 SQLite 경로에서 운영자가 `node server/index.mjs --revoke-device`를 실행하고 새 등록 코드로 서버를 시작한다. 월 호출 이력은 보존된다. 첫 등록의 응답을 받지 못했다면 같은 기기에서 같은 코드를 다시 시도할 수 있다.

현재 기본 한도는 KST 기준 월 100회다. `ITS_MONTHLY_LIMIT`를 올리기 전에 사용 중인 키의 허용량을 확인한다. 운영 환경에서 중계 접속과 실제 키 조회는 배포 승인 후 확인한다.
