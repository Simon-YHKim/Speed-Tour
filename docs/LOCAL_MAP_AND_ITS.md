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

## ITS 중계 (Cloudflare Workers)

중계는 Cloudflare Workers 무료 플랜에서 돈다. 코드는 `server/worker.mjs`, 설정은 `server/wrangler.jsonc`, 상태는 D1 `speed-tour-its`다. 무료 플랜 한도는 하루 10만 요청이다. ITS 키와 기기 등록 코드는 Cloudflare 시크릿에만 둔다. 저장소, APK, 문서, 대화에는 적지 않는다. Worker 로그는 꺼 둔다.

**시험.** Node.js 24에서 `node --test server/traffic-relay.test.mjs`를 실행한다. 가짜 ITS 응답과 로컬 SQLite(`server/local-d1.mjs`)로 다음을 확인한다. 실제 키나 실시간 API는 쓰지 않는다.

- 기기 등록과 권한
- 본문 크기 제한
- 월 한도와 5분 재사용(Worker 인스턴스 사이 포함)
- 코스 경계
- Worker 진입점

**처음 한 번.** Cloudflare 계정에 로그인한 뒤 `server/`에서 실행한다. 명령마다 `npx wrangler@4.173.1`로 버전을 고정한다.

1. `npx wrangler@4.173.1 login`
2. `npx wrangler@4.173.1 d1 create speed-tour-its`를 실행하고, 출력된 `database_id`를 `wrangler.jsonc`의 D1 항목에 넣는다.
3. `npx wrangler@4.173.1 d1 execute speed-tour-its --remote --file schema.sql`
4. `npx wrangler@4.173.1 deploy`를 실행한다. 출력된 `https://speed-tour-its.<계정>.workers.dev` 주소가 중계 주소다.
5. ITS 키를 넣는다. its.go.kr 마이페이지에서 키를 복사한 뒤 `Get-Clipboard | npx wrangler@4.173.1 secret put ITS_API_KEY`를 실행한다. 키 앞뒤의 공백과 줄바꿈은 중계가 지운다.
6. 등록 코드를 넣는다. 아래 PowerShell 명령은 32자리 코드를 만들어 시크릿에 넣고, 코드를 그 창에만 보여 준다.

```powershell
$b = New-Object byte[] 16; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $code = -join ($b | ForEach-Object { $_.ToString('x2') }); $code | npx wrangler@4.173.1 secret put ITS_DEVICE_PAIRING_CODE; "등록 코드: $code"
```

**앱.** `mobile/.env`의 `EXPO_PUBLIC_ITS_RELAY_URL`에 중계 주소를 넣고 빌드한다. 배포 빌드는 HTTPS 주소만 받는다. 앱에서 **설정 → 도로 정보 → 이 기기 등록**을 열고 등록 코드를 입력한다. 이후 브리핑에서 **교통 확인**을 누르면, 등록된 기기 인증과 코스 ID로만 조회한다. 설정 저장이나 지도 열기에서는 교통 요청을 보내지 않는다. 첫 등록의 응답을 받지 못했다면 같은 기기에서 같은 코드를 다시 시도할 수 있다.

**기기 교체.** 먼저 기존 기기를 해제한다.

```
npx wrangler@4.173.1 d1 execute speed-tour-its --remote --command "UPDATE devices SET active = 0 WHERE active = 1"
```

그다음 6번을 다시 실행해 새 등록 코드를 넣는다. 월 호출 기록은 남는다.

**한도.** 기본 한도는 KST 기준 월 100회이고, `wrangler.jsonc`의 `ITS_MONTHLY_LIMIT`로 정한다. 올리기 전에 사용 중인 키의 허용량을 확인한다. 개발용 키는 월 100건, 운영용 키는 월 1,000건이다. 같은 코스는 5분 동안 D1에 저장한 값을 다시 쓴다.

**로컬 실행.** `node server/index.mjs`는 같은 중계를 루프백에서 돌린다. 환경 변수는 `server/.env.example`을 따른다. `node server/index.mjs --revoke-device`는 로컬 기기 등록을 해제한다. Android 개발 빌드에서는 `adb reverse`와 루프백 HTTP로 확인할 수 있다.
