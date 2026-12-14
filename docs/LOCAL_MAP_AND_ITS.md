# 지도 홈과 ITS 회원 중계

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

## ITS 회원 중계와 관리페이지 (Cloudflare Workers)

두 시스템이 Cloudflare Workers 무료 플랜에서 따로 돈다. 상태는 같은 D1 `speed-tour-its`에 있다. 무료 플랜 한도는 하루 10만 요청이고 Worker 로그는 꺼 둔다.

| 시스템 | 코드·설정 | 주소 | 비밀값 |
|---|---|---|---|
| 회원 중계(앱이 부름) | `server/worker.mjs`, `server/wrangler.jsonc` | `https://speed-tour-its.<계정>.workers.dev` | `ITS_API_KEY` |
| 관리페이지(관리자만) | `admin/worker.mjs`, `admin/public/`, `admin/wrangler.jsonc` | `https://speed-tour-admin.<계정>.workers.dev` | `ADMIN_KEY` |

중계는 서울 근처에서 실행한다(`server/wrangler.jsonc`의 `placement.region`). 기본 위치에서는 싱가포르 데이터센터가 요청을 받았고, ITS가 응답하지 않아 모든 조회가 시간 초과로 끝났다(26.12.15 시험). 중계에는 관리 경로가 없고, 관리 Worker는 ITS 키를 모른다. 비밀값은 Cloudflare에만 둔다. 저장소, APK, 문서, 대화에는 적지 않는다.

**회원.** 회원은 관리자가 발급한 초대 코드(`XXXX-XXXX-XXXX-XXXX`, 1회용, 1~30일 유효)로만 가입한다. 서버에는 닉네임, 이 기기의 무작위 토큰 해시, 가입·접속 시각, 월 조회 수만 둔다. 이메일·비밀번호·위치·주행 기록은 받지 않는다. 앱의 **설정 → 회원 · 실시간 교통**에서 가입, 이번 달 조회 수 확인, 닉네임 변경, 탈퇴를 한다. 탈퇴하면 회원 행과 조회 수를 지우고, 그 회원이 쓴 코드에서 메모와 기기·회원 연결을 지운다. 기기를 바꾸면 관리페이지에서 그 회원의 **기기 교체 코드**를 만들어 새 기기에 넣는다. 새 교체 코드를 만들면 그 회원의 쓰지 않은 교체 코드는 취소된다. 닉네임은 비워도 되고, 옛 기기는 바로 막힌다. 가입 응답을 받지 못했다면 같은 기기에서 같은 코드를 다시 넣으면 된다.

**한도.** D1 `settings` 표에 있고 관리페이지 **한도**에서 바꾼다. 기본은 ITS 전체 월 100회(KST), 회원 기본 월 30회다. 회원마다 0~1000으로 따로 정할 수 있고, 0이면 정지 없이 실시간 조회만 막는다. 같은 코스는 5분 동안 D1에 저장한 값을 다시 쓰고, 이 재사용은 어느 한도에도 세지 않는다. ITS 개발용 키는 월 100건, 운영용 키는 월 1,000건이다. 전체 한도를 올리기 전에 키의 허용량을 확인한다.

**관리페이지.** 관리자 키를 넣으면 8시간 세션 쿠키(HttpOnly·Secure·SameSite=Strict)를 받는다. 접속 주소마다 10분에 10번까지 시도할 수 있다. 동시에 보낸 시도도 이 수를 넘지 못한다. 주소는 관리자 키를 섞은 해시로만 두고 10분이 지나면 지운다. 그래서 남의 시도 때문에 관리자가 막히지 않는다. 최근 기록에는 닉네임을 적지 않는다. 회원과 코드를 가리키기만 하고, 화면에는 지금의 닉네임이나 메모를 보여 준다. 삭제된 회원은 '삭제된 회원'으로 보인다. 기록은 180일 뒤 지운다. 화면은 개요(이번 달 ITS 호출, 회원 수, 게시판 글·신고 수, 최근 기록), 초대(발급·취소), 회원(정지·재개, 회원별 한도, 기기 교체 코드, 삭제), 게시판, 한도로 나뉜다. 초대 코드는 만들 때 한 번만 보이고 D1에는 해시만 남는다. Cloudflare Access(Zero Trust)는 무료 플랜도 결제수단 등록이 필요해 쓰지 않는다(DECISIONS 26.12.15 01:29).

**코스 제안 게시판.** 회원이 시·군마다 코스를 올리고 읽는다(DECISIONS 26.12.15 04:12). 게시판 단위는 `data/cities.ko.json`의 167곳이고 `key`가 식별자다. 코드는 `server/board.mjs`, 표는 `server/migrations/0003_board.sql`에 있다. 읽기와 쓰기 모두 회원만 한다. 등록되지 않은 기기는 401 `not_registered`, 정지된 회원은 모든 게시판 요청에서 403 `suspended`를 받는다.

- `GET /v1/board/cities` → `{ cities: [{ city, count }] }`. 보이는 글이 있는 시·군만, 목록 순서로 준다.
- `GET /v1/board/posts?city=<key>&before=<next>` → `{ posts, next }`. 최신순 20개씩이다. `next`는 해석하지 않고 다음 요청에 그대로 넣는다.
- `GET /v1/board/posts/<id>` → `{ post }`
- `POST /v1/board/posts` `{ city, title, note?, points }` → 201 `{ post }`
- `DELETE /v1/board/posts/<id>` → `{ ok: true }`. 작성자만 지운다.
- `POST /v1/board/posts/<id>/report` `{ reason }` → `{ ok: true }`. 사유는 `spam`·`danger`·`privacy`·`other`다. 회원마다 글 하나에 한 번만 세고, 자기 글은 신고할 수 없다.

글은 `{ id, city, title, note, points, distanceM, nickname, authorKey, mine, createdAt }`이다. 제목은 2~40자, 메모는 500자까지다. 메모만 줄바꿈을 받고, 다른 제어 문자와 U+FFFD는 둘 다 받지 않는다. 좌표는 `[위도, 경도]` 2~60개이고 위도 33~39, 경도 124~132 안이어야 한다. 소수 5자리로 반올림하고 연달아 같은 점은 하나로 줄인다. 길이는 서버가 계산하며 100m~300km여야 한다. 본문은 16KB까지다. 회원마다 KST 하루 5건까지 쓰고 넘으면 429 `board_quota`다. 하루 수는 그날 쓴 글 중 남아 있는 글로 센다. 입력이 틀리면 400 `bad_request`(JSON이 아니면 `invalid_request`), 숨겨졌거나 없는 글은 404 `not_found`다.

관리페이지 **게시판**은 숨기지 않은 글 가운데 신고된 글을 먼저 보여 주고, 숨긴 글과 전체 글도 볼 수 있다. 관리자는 글을 숨기거나 다시 보이게 하거나 지운다. 지우기는 두 번 눌러야 하고, 지우면 신고도 함께 지운다. 숨긴 글은 회원에게 보이지 않지만 작성자는 지울 수 있다. 관리 기록에는 작성자와 글 번호만 남기고 제목과 닉네임은 적지 않는다.

개인정보: 글에는 작성자의 지금 닉네임만 보인다. `authorKey`는 회원 ID로 만든 해시의 앞 16자다. 회원 ID를 드러내지 않고, 앱은 이 값으로 특정 작성자의 글을 숨긴다. 회원이 탈퇴하거나 관리자가 회원을 지우면 그 회원의 글, 그 글에 달린 신고, 그 회원이 한 신고를 함께 지운다.

**시험.** Node.js 24의 `mobile`에서 `npm run test:relay`를 실행하거나 `node --test server/traffic-relay.test.mjs server/board.test.mjs admin/admin-api.test.mjs`를 실행한다. 가짜 ITS 응답과 로컬 SQLite(`server/local-d1.mjs`, `server/migrations` 적용)로 다음을 확인한다. 실제 키나 실시간 API는 쓰지 않는다.

- 원격에 먼저 적용된 0001 위에 마이그레이션 적용
- 초대 가입, 재시도, 1회 사용, 기기 교체, 정지, 탈퇴
- 회원별·전체 월 한도, 5분 재사용(Worker 인스턴스 사이 포함), KST 월 전환
- 관리자 로그인, 세션 만료, 잘못된 키 제한(동시 시도 포함, 주소별), 출처가 없거나 다른 요청 차단
- 관리페이지가 만든 코드로 중계 가입, 한도 변경이 중계에 반영
- 본문 크기 제한, 코스 경계, Worker 진입점
- 게시판: 0002 위에 0003 적용, 글 쓰기·읽기·페이지, 입력 검증, 하루 5건(KST 경계, 동시 6건 중 5건), 미등록·정지, 작성자 삭제, 신고 1회, 숨김, 관리 목록·숨김·삭제와 기록, 탈퇴·회원 삭제 때 글과 신고 삭제

**처음 한 번.** 명령마다 `npx wrangler@4.173.1`로 버전을 고정한다. 로그인(`npx wrangler@4.173.1 login`)과 D1 생성(`d1 create speed-tour-its --location apac`)은 26.12.15에 끝났고, `database_id`는 두 `wrangler.jsonc`에 들어 있다.

1. `server/`에서 `npx wrangler@4.173.1 d1 migrations apply speed-tour-its --remote`를 실행한다. 0001은 이미 적용된 표와 같아서 그대로 지나가고, 0002가 회원 표를, 0003이 게시판 표를 만든다.
2. `server/`에서 `npx wrangler@4.173.1 deploy`를 실행한다. 출력된 주소가 중계 주소다.
3. ITS 키를 넣는다. its.go.kr 마이페이지에서 키를 복사한 뒤 `server/`에서 `Get-Clipboard | npx wrangler@4.173.1 secret put ITS_API_KEY`를 실행한다. 앞뒤 공백과 줄바꿈은 중계가 지운다.
4. `admin/`에서 `npx wrangler@4.173.1 deploy`를 실행한다. 출력된 주소가 관리페이지다.
5. 관리자 키를 넣는다. `admin/`에서 아래 PowerShell 명령을 실행하면 64자리 키를 만들어 비밀값에 넣고, 키를 그 창에만 보여 준다. 비밀번호 관리자에 저장한다.

```powershell
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $key = -join ($b | ForEach-Object { $_.ToString('x2') }); $key | npx wrangler@4.173.1 secret put ADMIN_KEY; "관리자 키: $key"
```

6. 관리페이지에 로그인해 초대 코드를 만든다.

**앱.** `mobile/.env`의 `EXPO_PUBLIC_ITS_RELAY_URL`에 중계 주소를 넣고 빌드한다. 배포 빌드는 HTTPS 주소만 받는다. 회원이 브리핑에서 **교통 확인**을 누를 때만 회원 토큰과 코스 ID로 조회한다. 설정 저장이나 지도 열기에서는 요청을 보내지 않는다.

**스키마 변경.** `server/migrations/`에 다음 번호의 SQL을 더하고 `server/`에서 `d1 migrations apply --remote`로 적용한다. 관리 Worker는 같은 폴더를 가리키기만 하고 적용하지 않는다.

**로컬 실행.** `node server/index.mjs`는 같은 중계를 루프백에서 돌린다. 환경 변수는 `server/.env.example`을 따른다. `node server/index.mjs --create-invite`는 로컬 DB에 7일짜리 초대 코드를 만들어 그 터미널에만 보여 준다. Android 개발 빌드에서는 `adb reverse`와 루프백 HTTP로 확인할 수 있다. 관리페이지는 `admin/`에서 `npx wrangler@4.173.1 dev --local`로 띄우고, `admin/.dev.vars`에 `ADMIN_KEY=`를 둔다(gitignore).
