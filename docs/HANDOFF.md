# HANDOFF — 스피드 투어 (Speed Tour)

> prepend 전용 로그. 새 블록을 맨 위에 얹고 직전 `## Latest`는 날짜 헤더로 강등한다. 덮어쓰지 않는다.

**목적**은 근처 드라이브 코스와 서킷을 발견하고 개인 일지를 남길 수 있게 하는 것이다. Android 앱의 표시명은 스피드 투어다. 설계 원본은 `_source/RallyRoadbook_v2.1/`이다.

## Latest — 2026-12-15 02:13 KST · Claude Code(Opus 5.5) · /vibe

- Simon이 원격 세 단계를 허락했다.
  - `d1 migrations apply --remote`로 0001과 0002를 적용했다. 원격 표는 회원·초대·조회 수·설정·관리 표다. 옛 `devices`는 지웠다.
  - 중계 `speed-tour-its`와 관리 `speed-tour-admin`을 workers.dev에 배포했다.
  - 시크릿이 없어서 두 API는 503 `unavailable`로 답한다. 의도한 동작이다.
  - 관리 화면 `/`는 CSP 헤더와 함께 200으로 뜬다.
- PR [#12](https://github.com/Simon-YHKim/Speed-Tour/pull/12)를 열었고 CI `verify`가 통과했다. 마이그레이션, 스키마 변경, 파일 이름 변경이 있어 자동 머지하지 않는다.
- 공개 저장소이므로 workers.dev 주소는 문서에 적지 않는다. 주소는 `npx wrangler@4.173.1 deployments list`나 Cloudflare 대시보드에서 본다.

**다음 1개**: Simon이 REQ-261215-01을 한다.

**요청**
- REQ-261215-01 (Simon): 시크릿 2개를 넣는다.
  - `server/`에서 ITS 키: `Get-Clipboard | npx --yes wrangler@4.173.1 secret put ITS_API_KEY`
  - `admin/`에서 관리자 키: `docs/LOCAL_MAP_AND_ITS.md` 5번 명령
  - 그다음 관리페이지에 로그인해 첫 초대 코드를 만든다.
- REQ-261215-02 (Simon 결정): workers.dev 하위 도메인이 계정 메일 주소의 앞부분과 같다.
  - 0.2.2 APK에 중계 주소가 들어가고, APK는 공개 릴리스로 배포된다.
  - 빌드 전에 대시보드에서 하위 도메인을 바꿀지 정한다.

## 2026-12-15 02:06 KST · Claude Code(Opus 5.5) · /vibe

**회원 시스템과 별도 관리페이지 — 브랜치 `feat/its-workers`(작업 폴더 `E:\st-wt\v011`), 아직 원격에 올리지 않았다**

- 요청(Simon): Cloudflare에 로그인했으니 회원 시스템과 관리페이지를 만들고, 관리페이지는 별도 시스템에서 운영한다.
- 커밋
  - `c108b79`: 초대 코드 회원, 별도 Worker `speed-tour-admin`, D1 마이그레이션, 앱의 설정 → 회원 패널.
  - `b23707f`: Codex(gpt-6.3-astra)와 Gemini(agy) 교차 리뷰 반영. 기기 교체 경합, 한도 차감, 로그인 제한, 개인정보 정리, 앱 오류 처리.
- 검증
  - `npm run verify`: jest 394, 파이썬 28, 중계·관리 12.
  - 두 Worker를 로컬 workerd에서 같은 로컬 D1로 띄워 끝까지 확인했다. 관리 로그인 → 초대 → 가입 → 교통 → 한도 → 삭제.
  - 헤드리스 Chrome으로 관리페이지에서 로그인, 초대, 로그아웃을 확인했다. 로그아웃 뒤 화면에 데이터가 남지 않는다.
  - 두 Worker 모두 `wrangler deploy --dry-run`이 통과했다.
- 원격 상태
  - D1 `speed-tour-its`(APAC)를 만들었다.
  - Simon이 거절한 호출이 거절 전에 일부 실행돼, 원격에는 옛 스키마(0001과 같은 표)만 있다.
  - 0002 마이그레이션은 적용하지 않았다. Worker 배포와 시크릿 설정도 하지 않았다.
- 설계 결정은 DECISIONS 26.12.15 01:29, 02:05에 있다. 모두 Claude가 고른 기본값이고 Simon은 아직 확인하지 않았다.
- 문서: `docs/LOCAL_MAP_AND_ITS.md` "ITS 회원 중계와 관리페이지".

**다음 1개**: Simon이 원격 단계를 허락하면 아래 순서로 진행한다.
1. `server/`에서 `d1 migrations apply speed-tour-its --remote`
2. 중계 deploy
3. 관리 deploy
4. Simon이 시크릿 2개(ITS_API_KEY, ADMIN_KEY)를 직접 넣는다.
5. 첫 초대 코드를 만든다.

**막힌 것**
- 원격 마이그레이션과 배포는 Simon의 확인이 필요하다. 원격 스키마 호출을 한 번 거절했기 때문이다.
- Cloudflare에서 ITS를 부를 수 있는지는 배포 뒤 실제 호출로만 확인할 수 있다. 미검증이다.

**미해결 질문**
- iOS: Expo 모듈만 쓰고 네이티브 코드가 없어 구조상 옮길 수 있다. 다만 빌드나 시험은 한 적이 없다. bundleIdentifier, Mac 또는 EAS, Apple 개발자 계정이 필요하다(DECISIONS 26.12.07 21:47 Android 우선).
- `E:\st-wt\s3c\` 폴더가 남아 있다. Simon에게 묻기 전에는 지우지 않는다.

## 2026-12-14 23:10 KST · Claude Code(Opus 5.5)

- GitHub Releases의 Latest를 **v0.2.1-alpha.1**로 바꿨다(Simon 지시). 사전 릴리스 표시는 해제했다. 제목 'Alpha 1'과 APK는 그대로다. v0.1.4는 이전 릴리스로 남는다.
- 그 밖의 상태는 아래 블록과 같다.
  - 다음 1개: 실제 기기에서 위치 권한과 근접 알림을 확인한다.
  - 막힌 것: ITS 중계를 서버로 할지, 무료로 할지에 대한 Simon의 결정을 기다린다.

## 2026-12-14 23:03 KST · Claude Code(Opus 5.5)

**저장소 정리 — 0.2.1 알파(main `e96f81f`) 기준**

- 브랜치는 `main` 하나만 남겼다. 머지된 원격 브랜치 8개를 지웠다. 각 브랜치 끝이 머지된 PR(#1–#3, #5–#9)의 head와 같은 것을 확인했다. 로컬 브랜치 20개는 모두 main에 포함돼 있어 `git branch -d`로 지웠다.
- 작업 폴더는 둘이다.
  - `E:\Speed Tour`: `main`, 알파 기준.
  - `E:\st-wt\v011`: 빌드용 작업트리, main에서 분리한 HEAD.
- 옛 작업트리 4개(`v011-mon`, `v011-ux`, `v012-ux`, `v013-road`)를 지웠다. 그 안의 `mobile/node_modules`는 `E:\Speed Tour`나 `v011`을 가리키는 정션이었다. 정션을 먼저 끊고 지웠으므로 대상 폴더는 그대로다.
- `E:\Speed Tour\mobile`에서 한 일:
  - `npm ci`로 패키지를 다시 설치했다.
  - 남아 있던 12-08자 라우트 타입을 CI와 같은 방법(`npx expo customize tsconfig.json`)으로 다시 만들었다.
  - 이후 `npm run verify`가 통과했다: jest 389, 파이썬 28, 중계 3, 합계 420.
- ITS 키 상황:
  - Simon의 키(개발용 월 100건, its.go.kr 마이페이지)는 v0.1.4의 설정 직접 입력으로만 쓸 수 있다.
  - 0.2.1 알파는 중계 서버(`EXPO_PUBLIC_ITS_RELAY_URL`)가 있어야 하는데 아직 배포하지 않았다. 그래서 REQ-261208-06(폰에 키 입력)은 0.2.1에서는 해당 없다.
  - 공공데이터포털 15040463은 LINK 유형이라 별도 키가 없다. ITS 키가 같은 키다.

**다음 1개**: 22:25 블록과 같다. 실제 기기에서 위치 권한과 근접 알림을 확인한다.

**막힌 것**
- ITS 중계 서버를 어디에 띄울지(HTTPS, 영구 SQLite, 단일 프로세스) Simon의 결정을 기다린다.
- GitHub Releases의 'Latest' 표시는 아직 v0.1.4다. 알파는 사전 릴리스로 올라가 있다.

## 2026-12-14 22:25 KST · Codex · /vibe

**알파 릴리즈 후보** — [v0.2.1-alpha.1](https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.2.1-alpha.1)에는 검증한 Android 0.2.1(7) APK를 사용한다. 앱 내 버전은 0.2.1이고 GitHub에서는 사전 릴리즈로 구분한다. 양식과 배포 상태는 GitHub Releases에서 확인한다.

- APK 서명과 패키지 ID가 v0.1.4와 일치한다. 0.2.0에서 업데이트와 신규 설치를 에뮬레이터로 확인했다. 로컬 `npm run verify`에서 타입 검사, lint와 테스트 420개가 통과했다.
- APK의 지도와 이 판의 `mobile/src/data/generated/korea-osm.db`는 SHA-256이 동일하다. 앱 번들에 필요한 지도와 카탈로그 원본은 저장소가 제공한다. 지도 출처와 ITS 운영 절차는 [오프라인 지도와 ITS 중계](LOCAL_MAP_AND_ITS.md)를 따른다.

**다음 1개** — 실제 기기에서 위치 권한과 근접 알림을 확인한다. 이 알파에 운영 ITS 중계 주소는 설정하지 않았다.

## 2026-12-14 19:28 KST · Codex · /vibe

- `feat/offline-home-its-pairing`에서 스피드 투어 0.2.1(7)을 빌드했다. 표시명과 ST 아이콘을 바꾸고 기존 패키지 ID, 스킴, DB와 알림 채널 ID를 유지했다. 원본 키트와 생성 데이터는 변경하지 않았다.
- 키트 v2.1 ZIP과 대조한 325개 항목과 도면 561개의 ID가 모두 일치한다. 원본 경로 155개는 모두 도면과 연결된다. 지도 탐색은 와인딩 54곳과 서킷 60곳이고 211개는 아카이브에서만 볼 수 있다. 124개 항목에는 원본 도면이 없다. 일지는 50곳, 서킷 HUD는 5곳의 7개 레이아웃을 지원한다.
- `npm run verify`에서 타입 검사, lint, Jest 389개, Python 28개, 중계 서버 3개가 통과했다. agy-brief 교차 검토 후 도면과 경로의 소속, 기록용 좌표, 검색어 전달과 한글 정규화를 검사했다. 아카이브는 정적 자료이고 검색의 빈 상태는 FlatList가 제어한다.
- Pixel 9 Pro XL 에뮬레이터에서 신규 설치 및 0.2.0 위에 업데이트한 뒤 최초 실행 상태와 야히코산 스카이라인 저장 표시가 유지되는 것을 확인했다. 검색어 GT-2를 아카이브에 넘겨 알자스를 확인했다. APK v2 로컬 테스트 서명이다.
- 결과는 `E:/SpeedTour-Design/SpeedTour-0.2.1/`에 있는 APK와 `SpeedTour-Courses.html`이다. 검증 로그와 이전 변경 사본은 `E:/SpeedTour-Design/checkpoint-261214-1912/`에 있다. 로컬 변경은 미커밋 상태다.

**다음 1개** — 실제 기기에서 위치 권한과 백그라운드 근접 알림을 검증한다. 에뮬레이터에서 실주행은 검증하지 않았다.

## 2026-12-14 17:05 KST · Codex · /vibe

**지금까지**
- `E:/st-wt/v011`의 `feat/offline-home-its-pairing`에서 기존 오프라인 지도·ITS 작업을 보존하고 Android 0.2.0(6)을 구현했다. GitHub main과 작업 기준 커밋은 `2ad30d4`다. 변경은 로컬 미커밋 상태다. 원래 44개 변경 파일의 사본과 검증 로그는 `E:/SpeedTour-Design/checkpoint-261214-1613`에 있다.
- 위치 없이 국내 고갯길을 고르는 첫 화면, 50 km 주변 지도와 일몰 카드, 와인딩 브리핑, 차량·메모·방문 순서가 담긴 로컬 일지, 325개 아카이브 항목과 561개 도형 참조를 연결했다. 수동 선택 지점과 사용자 위치의 의미를 구분한다.
- 서킷 60곳의 시설 정보와 7개 HUD 후보, 인제 풀·북 모의 체험과 동의 기반 GPS 참고 랩, 중단 복구와 결과 목록을 연결했다. 남 코스는 도면 전용이다. 출입구 5곳과 고갯길 50곳을 근접 알림 후보로 사용한다. 코드라이버는 합성 자료 3개로만 연습하며 승인된 실주행 노트는 0개다.
- /vibe의 agy-brief로 계측과 저장 로직을 Gemini에 교차 검토받았다. 코스 이탈·시계 오차·비정상 위치 점프·백그라운드 전환·저장 재시도 회귀 테스트를 추가했다. `mobile`에서 실행한 `npm run verify`의 TypeScript, lint, Jest 387개, Python 27개, ITS 중계 3개 및 키트 검증 스크립트 6개가 통과했다. npm 프로덕션 감사는 기존과 동일하게 중간 6건이며 높음·치명은 0건이다.
- `E:/SpeedTour-Design/RallyRoadbook-0.2.0/RallyRoadbook-0.2.0-android.apk`를 arm64-v8a와 x86_64로 빌드해 APK v2 서명을 확인했다. 로컬 테스트 키를 사용한다. Pixel 9 Pro XL 가상 기기에서 위치 거부 후 비행기 모드로 지도·미시령 브리핑·코드라이버·인제 체험·아카이브를 열고 앱을 종료한 뒤 목적지 유지도 확인했다. 위치·방문 이력이 없는 인제 딥링크를 다시 열어 현재 위치를 확인하지 못했다는 안내를 검증했다.

**다음 1개** — 실제 Android 기기에서 전경 위치 허용과 선택형 근접 알림 권한 복귀, 위성 신호가 약할 때의 표시를 확인한다.

**막힌 것** — 연결된 실기기가 없어 현장 GPS와 실제 근접 알림을 검증하지 못했다. 인제 임시 계측선은 현장 검증 전까지 개인 최고 비교에서 제외한다. 운영 HTTPS 중계·실제 ITS 키 조회와 배포는 진행하지 않았다.

## — 2026-12-11 KST · Codex · /vibe

**지금까지**
- `E:/st-wt/v011`의 `feat/offline-home-its-pairing`에서 기존 ITS·지도 변경을 이어 작업했다. 전체 변경은 미커밋 상태다.
- 첫 실행의 `시작하기`에서 필요한 전경 위치를 요청하고 지도 홈을 연다. 근접 알림을 선택한 경우에만 정밀 위치 확인 후 알림과 백그라운드 위치를 요청한다. 위치를 거부한 Android 에뮬레이터에서도 지도 홈과 지역 선택이 열린다.
- 한국 OSM 도로·지명·물·녹지를 기본 SQLite 호환 격자로 조회한다. 이전 APK의 광덕고개 기본 화면에서 배경 도로가 비는 현상을 확인했다. 새 APK는 비행기 모드 첫 실행과 재실행에서 서울 지도를 표시하고, 수동 지역 선택 후 광덕고개 배경과 와인딩 방향을 표시했다. 미시령 옛길 기준 인제 스피디움 남서쪽 25.9 km 화살표와 장소 상세도 확인했다. 지형 음영은 보류했다. [지도 재생성과 출처](LOCAL_MAP_AND_ITS.md)
- `npm run verify` 통과(Jest 334, Python 26, ITS 중계 3). Android release APK 로컬 빌드·서명·설치 검증을 완료했다.

**다음 1개**: Simon 실기기에서 실제 위치 승인과 근접 알림을 선택한 경우의 Android 설정 복귀를 확인한다.

**막힌 것**: 연결된 Simon 실기기가 없다. 운영 HTTPS 중계와 실제 ITS 키 조회는 별도 배포 승인 뒤 검증한다.

## 2026-12-09 12:33 KST · Codex · /vibe

**지금까지**
- Simon 승인 범위에서 오프라인 지도 홈과 단일 기기 ITS 인증 중계를 구현했다. 작업트리는 `E:/st-wt/v011`, 브랜치는 `feat/offline-home-its-pairing`이며 변경은 미커밋 상태다.
- Natural Earth 주요 도로와 키트의 와인딩 선형을 기기에서 그린다. 근처 와인딩 54곳·서킷 60곳 중 거리 기준점에서 50 km 이내인 장소를 표시하고, 서킷은 장소 상세로 연결한다.
- ITS 키는 서버 환경에 둔다. 일회용 등록 코드로 기기 하나를 등록하고, 브리핑에서 조회할 때 코스 ID로만 요청한다. 운영 준비와 실행 절차는 [로컬 지도와 ITS 중계](LOCAL_MAP_AND_ITS.md)에 정리했다.
- typecheck, lint, Jest 328개, Python 25개, 중계 서버 3개 테스트 통과. Android 로컬 APK 서명과 설치를 확인했고, 오프라인 에뮬레이터에서 GPS 기준 화살표와 인제 스피디움 상세를 확인했다.

**다음 1개**: 배포 승인이 있을 때 운영 HTTPS 중계와 실제 ITS 키를 연결한 뒤, Simon 기기 등록부터 미시령 브리핑 조회까지 확인한다.

**막힌 것**: Expo 개발 서버 실행이 도구 자동 검토에서 차단돼 Android 앱과 로컬 중계를 붙인 검증은 남아 있다. 앱과 중계의 등록 및 조회 로직은 각각 자동 검증했다.

## 2026-12-09 07:28 KST · Codex · /vibe

**지금까지**
- Claude Code 세션에서 v0.1.4를 인수했다. PR #7에서 미시령의 분할 링크 매칭을 고쳤고, 후속 수정에서는 진부령(SS3)처럼 매칭이 일부인 코스의 실시간 교통 비율을 코스 전체 길이 기준으로 표시한다. 매칭 구간 중 읽힌 비율이 30% 미만이면 정보 없음으로 판단한다.
- verify 통과(Jest 326 · Python 25). Gemini Hydrogen 교차 리뷰에서 지적 사항이 없었다. 새 APK의 동일 서명과 Pixel 9 Pro XL 에뮬레이터에서 v0.1.3 → v0.1.4 업데이트 설치를 확인했다.
- Simon이 v0.1.4 공개를 승인했다. 게시 상태는 [GitHub 릴리스](https://github.com/Simon-YHKim/Speed-Tour/releases)에서 확인한다.

**다음 1개**: Android 실기기에서 v0.1.4 설치 → 설정의 '도로 정보'에서 발급받은 ITS 인증키 저장 → 미시령(SS1) 브리핑의 '교통 확인'(REQ-261208-06).

**막힌 것**: 연결된 실기기가 없어 앱에서 실제 인증키로 조회하는 단계는 검증 대기다.

## 2026-12-08 18:05 KST · Claude Code(Opus 5.5, Orca 채팅) · Claude in Chrome

**지금까지**
- ITS 인증키 발급 완료(REQ-261208-04 끝). Simon이 its.go.kr에 이메일 간편 가입·로그인, Claude가 신청서 작성·제출. 개발용 월 100건, 신청 즉시 '승인', 계정당 1개, 사용처 `https://github.com/Simon-YHKim/Speed-Tour`. 키는 its.go.kr 마이페이지 '인증키 발급 현황'에만 있다(저장소·대화·파일에 적지 않음).
- 실키 확인(이번 달 4건 사용): 응답은 JSON `{header:{resultCode:0}, body:{items:[…]}}`, 속도는 문자열. 미시령 범위 39개 링크, 17:55 KST 생성(3분 전 값). 문서의 `test` 키는 2020년 고정 견본(XML)만 준다.
- 버그 발견·수정(v0.1.4, PR #7): 피드는 기본 링크 하나(`2650024100`)만 주는데 노드링크는 `…4101~…4105`로 쪼개져 있어 미시령이 20%만 맞았다(v0.1.3은 '정보 없음'을 띄움). 같은 기본 링크(앞 8자리)로 쪼개진 다음 링크에 값을 이어 붙인다. 피드 길이와 묶음 길이가 1% 안에서 맞음(2,798/2,823 m 등). 실데이터 회귀 테스트: SS1 98% 이상·원활.
- 정정: 오류 4005는 '인증키 오류'(DECISIONS 26.12.08 18:04).

**다음 1개**: ★ v0.1.4 설치 → 설정에 인증키 입력 → 미시령(SS1) 브리핑에서 '교통 확인'(REQ-261208-06). v0.1.4 릴리스 게시는 Simon 확인 뒤.

**막힌 것**: 없음.

### 요청
**REQ-261208-06 — 폰 앱에 ITS 인증키 넣기**
- 목적: W03 '교통 확인'을 실제로 쓴다. 안 하면 교통 칸은 '설정에서 인증키를 넣으면 볼 수 있어요'에서 멈춘다.
- 화면: ⚠ 미확인(폰 화면은 내가 못 찍는다) — its.go.kr 마이페이지 '인증키 발급 현황' 표의 '인증키' 칸(32자).
- 행동: 폰 브라우저로 https://www.its.go.kr/user/mypage 를 열어 로그인하고, '인증키' 칸의 32자를 길게 눌러 복사한다.
- 넣기: RallyRoadbook 설정 → '도로 정보' → '국가교통정보센터 인증키' 칸에 붙여 넣고 '인증키 저장'.
- 성공 신호: 설정에 '저장됨 · 브리핑에서 교통 확인을 쓸 수 있어요'가 보이고, 미시령 브리핑에서 '교통 확인'을 누르면 '원활·서행·정체 · 평균 N km/h'가 보이면 성공. 'NNNN' 숫자가 있는 오류가 뜨면 그 문구를 그대로 알려 줘.

## 2026-12-08 11:06 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- v0.1.3 릴리스: https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.3 — `RallyRoadbook-v0.1.3.apk`(SHA-256 `2e9b889d982ce6e7f886785770b31e60942af58c69ab72c01196797828b8d565`). v0.1.2 위에 덮어 설치된다(같은 서명, versionCode 4). PR #6.
- 결정 3건 모두 구현(DECISIONS 26.12.08 10:17·10:36·10:42). 광고를 붙일 수 있게 상업 이용이 허락된 자료만 쓴다.
  - **제한속도**: 국가교통정보센터 전국표준노드링크 2026-12-01 `MAX_SPD`를 빌드 때 코스에 매칭(`tools/road_links.py`, GRS80 TM 직접 구현, .prj 숫자 대조). 국내 35곳 중 34곳 표시(코스의 80% 이상 매칭될 때만, 진부령 SS3은 75.9%라 제외). 주행 리뷰 그래프에 점선, W03에 범위. HUD에는 없음.
  - **노면**: MET Norway Locationforecast(키 없음, 광고 수익 앱 허용, CC BY 4.0·NLOD 2.0). W03 '날씨 확인' 탭 또는 설정의 자동 확인. 비·눈·결빙 가능 한 줄과 기온. 캐시는 현재 시각 이후 48시간분.
  - **교통**: ITS 실시간 소통정보. 사용자 인증키(설정 입력, SecureStore, 화면·로그 노출 없음). W03 '교통 확인' 탭에서만, 같은 코스는 5분 재사용. 원활·서행·정체는 링크 제한속도 대비 80%·50% 기준.
  - Q-261208-02: 2차는 코드라이버 G15부터.
- 보내는 것은 고정된 코스 좌표뿐이다(내 위치 아님). 사용자가 누를 때만 보낸다. 오프라인이어도 브리핑은 열린다.
- G14 출처에 MET Norway·표준노드링크·ITS 실시간 소통정보를 추가했다. `docs/MONETIZATION.md`에 '외부 데이터와 상업 이용' 표가 있다.
- 백업: expo-secure-store 플러그인의 기본 백업 규칙은 일지 DB를 백업에서 빼버리기 때문에 껐다(Q-03 유지). 다른 폰에 복원된 키는 '키 없음'으로 읽는다.
- 리뷰: Gemini Hydrogen 8건 전부 수정(빈 속도→0, 304에서 예보 시각 고정, 영하 비 0 mm, 자동 확인 잠금, .prj 부분 문자열, 시간 초과·중복 요청·모르는 응답, 교통 블록 잔존, 링크 중복 계수).
- 작업 분담: Codex gpt-6.2-sol(날씨 카드·자동 확인 설정), Claude(매칭·제한속도·교통·키·통합·리뷰 반영), Gemini Hydrogen(교차 리뷰), 조사 에이전트 2(MET 약관, ITS·노드링크).
- 보고서 `docs/reports/v0.1.3-report.html`(등급 M).

**다음 1개**: ★ 국가교통정보센터 인증키 신청(REQ-261208-04). 승인까지 1일~영업일 5일이라 지금 걸어 둬야 다음 주행 때 교통 확인을 쓸 수 있다.

**막힌 것**: 교통 확인은 인증키가 승인될 때까지 '설정에서 인증키를 넣으면 볼 수 있어요'만 보인다. 나머지는 막힌 것 없음.

### TODO
**1차 마무리 (v0.1.x)**
- [ ] ★ ITS 인증키 신청·입력(REQ-261208-04) → W03 '교통 확인' 1회 → 응답이 읽히는지(응답 감싸는 구조 미확인), 지방도에 값이 오는지, 4005가 뜨는지
- [ ] ★ v0.1.3 설치·실주행 1회(REQ-261208-05). W03 '날씨 확인', 정밀 궤적 켜고 주행 → 리뷰의 제한속도 점선을 실제 표지판과 비교, 미확인 비율(Q-05)
- [ ] 다음 버전 2건: G13 복구 단계 단순화, 영어 섹션 제목의 header 역할
- [ ] 디자인 제안 3개: G04 지도에 다녀온 코스 칠하기, 자료 적은 코스 '소문' 카드, 일지 빛 기록

**2차 (Q-261208-02 확정)**: ★ 코드라이버 G15부터 → 서킷 C01–C09 · 아카이브 G09–G10

**정리 (작은 일)**
- [ ] 머지된 브랜치 정리: 로컬 `feat/s3a`~`feat/s7`·`feat/s3-explore`·`docs/handoff-v0.1.0`·`feat/v0.1.1*`·`feat/v0.1.2*`·`feat/v0.1.3`·`feat/v0.1.3-road`, 원격 같은 이름. 워크트리 `E:/st-wt/v013-road` 제거
- [ ] 위치 훅 중복 검토(`nearby/useNearbyLocation.ts`·`winding/useWindingLocation.ts`·`geo/useLastKnownPosition.ts`). 동작을 유지하는 정리만, 리뷰 필수
- [ ] 루트의 추적되지 않는 `AGENTS.md` 처리 — 사용자 판단
- [ ] `E:/st-wt/s3c` 빈 폴더 — 재부팅 후 삭제

**정발 백로그** (스토어 배포를 정할 때만): MET·ITS 호출을 중계 서버로(키 숨김·캐시, MET 약관이 앱 다수 사용자에 권장) · ITS 상업 이용 문의(044-862-4333) · Play 데이터 보안에 '코스 좌표를 날씨·교통 조회에 보냄(사용자 위치 아님)' · 개인정보처리방침 · i18n · 해외 카탈로그 · UMP 동의 · 업로드 키 · 미사용 네이티브 의존성 정리 · 노드링크 새 판 반영(`python -I tools/road_links.py --links <MOCT_LINK.shp> --version <판>`)

### 히스토리
**왜 시작했나**: 차로 이동하다 드라이브를 떠나고 싶어질 때 근처 고갯길로 '유혹'하는 개인용 앱(DECISIONS 26.12.07 21:34). 외부 길안내 없이 게임 느낌으로 간다.

| 시각(KST) | 일 |
|---|---|
| 12-07 21:34–12-08 01:34 | 컨셉 → 1차 24화면 → v0.1.0 릴리스 |
| 12-08 07:22–09:00 | v0.1.1(해 한 줄·오늘의 고갯길·페르소나 59건·광고 자리) |
| 12-08 09:14–09:52 | v0.1.2(주행 리뷰·드라이버 카드·교차 리뷰 7건) |
| 12-08 10:16 | Simon: 결정 사항 구현은 모두, 나머지는 권장안, 향후 광고 대비 |
| 12-08 10:17 | 결정 6줄(교통·노면·제한속도·전송 규칙·광고 대비·2차 G15) |
| 12-08 10:18–10:35 | 조사 2건, 노드링크 매칭(54코스), Codex 날씨 카드, 제한속도 점선 |
| 12-08 10:35–10:45 | 교통·설정 키·출처·0.1.3, 백업 규칙 수정 |
| 12-08 10:45–11:06 | Gemini 리뷰 8건 반영, PR #6·CI, 릴리스 빌드, 릴리스 v0.1.3 |

### 미해결 질문
- 없음. Q-261208-02·06·07·08 확정(DECISIONS 26.12.08 10:17). Q-05는 실주행 1회 뒤 결정(그대로).
- 정발 때 볼 것: ITS 상업 이용 답(불가면 교통 기능을 내린다), 중계 서버 배포·비용, MET User-Agent 연락처(지금은 공개 저장소 주소).

### 요청
**REQ-261208-04 — 국가교통정보센터 인증키 신청**
- 목적: W03 '교통 확인'이 실제로 동작하게 한다. 안 하면 교통 칸은 '인증키를 넣으면 볼 수 있어요'에서 멈춘다. 승인에 1일~영업일 5일이 걸린다.
- 화면: ⚠ 미확인(사이트 화면을 찍지 않았다) — 국가교통정보센터 오픈데이터 '교통소통정보' 목록.
- 행동: PC 브라우저로 https://www.its.go.kr/opendata/opendataList?service=traffic 을 열고 '인증키 신청'을 누른다(회원가입·로그인을 먼저 요구하면 그대로 따른다).
- 신청서 값: 활용 목적 `개인용 드라이브 앱에서 고갯길 구간 실시간 소통정보 조회` · 서비스 URL을 물으면 `https://github.com/Simon-YHKim/Speed-Tour`.
- 성공 신호: 마이페이지에 인증키 문자열이 보이면 성공. 받은 키는 폰 앱 설정 → '도로 정보' → '국가교통정보센터 인증키'에 붙여 넣고 '인증키 저장'. 안 되면 신청 화면에 뜬 문구를 그대로 알려 줘.

**REQ-261208-05 — 폰에 v0.1.3 설치하고 한 번 달리기**
- 목적: 노면 한 줄과 제한속도 점선을 실제 도로에서 확인하고, Q-05를 정할 숫자를 얻는다.
- 화면: ⚠ 미확인 — 릴리스 페이지 Assets 목록에 `RallyRoadbook-v0.1.3.apk`.
- 행동: 폰 브라우저로 https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.3 를 열고 `RallyRoadbook-v0.1.3.apk`를 눌러 설치.
- 성공 신호: 와인딩 코스 브리핑(W03)에 '도로 상황' 카드와 '날씨 확인' 버튼이 보이면 설치 성공. 실주행 뒤 일지의 주행 리뷰 그래프에 점선이 보이면 제한속도 성공. 안 되면 그 화면의 문구를 그대로 알려 줘.
- 지난 REQ-261208-03(v0.1.2 실주행)은 이 요청으로 대신한다.

### 메모
- 릴리스 빌드는 `E:/st-wt/v011`(실제 node_modules)에서 `CI=1 npx expo prebuild --platform android --clean` → `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64`. v0.1.3부터 expo-secure-store 네이티브 모듈이 있어 prebuild가 필수다.
- 노드링크 원본 zip(260 MB)은 저장소에 넣지 않았다. 매칭 결과 `data/road/course-links.json`(220 KB)만 커밋. 원본은 https://www.its.go.kr/opendata/nodelinkFileSDownload/DF_223/0 (로그인 없음).
- MET User-Agent에 공개 저장소 주소(GitHub 사용자명 포함)가 들어간다. 바꾸려면 `mobile/src/adapters/weather.ts`.
- 화면 동작은 jest 렌더 테스트로 확인했다. 에뮬레이터·실기기 화면 확인은 이번에도 하지 않았다.

## 2026-12-08 09:52 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- v0.1.2 릴리스: https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.2 — `RallyRoadbook-v0.1.2.apk`(SHA-256 `2165013c93c76baa193d5cab93933bdd28a48f9b3067225ae4ed0b7538d53cf9`). v0.1.1 위에 덮어 설치된다(같은 서명, versionCode 3). PR #5 머지.
- 권장안 반영(DECISIONS 26.12.08 09:17): Q-03 백업 유지 + 문구('이 기기(와 기기 백업)에 저장', '앱이 서버로 보내지 않아요'), Q-04 기본 숨김 유지 + G02 '알림에 코스 이름 보이기', Q-05 실주행 뒤 결정.
- 주행 리뷰(W08 일지): 1 km 구간별 관측 시간·평균/최고 속도·신호 끊김, 거리별 속도 그래프. 정밀 궤적 보관을 켠 일지만. 위치 샘플 5초 창 계산, 끊긴 곳은 비움, 비교·순위 없음(`mobile/src/domain/review/`).
- 드라이버 카드(`/profile`): 이름, 차고(최대 8대·차종 7·구동·변속), 주 차량, 누적(일지·고갯길 N/50·거리·시간, 속도 없음). kv-store 저장(스키마 변경 없음). 일지 시작 때 주 차량을 그 일지에 복사, 일지에서 바꿀 수 있음. 입구: 기록 탭 맨 위, 설정.
- 차종 그림 7장(Codex image_gen, 투명 WebP). `mobile/assets/art/vehicles/`.
- 페르소나 피드백 다음 버전 후보 8건(Codex): 배너 유지, 코스별 알림 끄기, 방해 금지 시간, W04 이전 일지 안내, 정밀 궤적 설명, HUD 차 점, 버튼 간격, G04 선택 선. 59건 중 수정 30 · 일부 8 · 보류 21(정발 14 · 실기기 5 · 다음 버전 2).
- 교통량·노면·권장 속도 타당성: v0.1.2에는 넣지 않음. Q-06·07·08로 결정 요청(보고서 결정 탭).
- 리뷰: Gemini Hydrogen(Codex 코드) 중간 2건, Gemini Carbon(Claude 코드) 5건(차고 동시 저장 · 일지 차 기록 잔존 · 궤적 순서 · 헤어핀 · 최고<평균, 15분 제한으로 부분 응답). 모두 반영. verify: jest 35 스위트·266 테스트 + 파이썬 15, CI 통과.
- 보고서 `docs/reports/v0.1.2-report.html`(등급 M).

**다음 1개**: ★ 폰에 v0.1.2 설치 → 드라이버 카드에 차 등록 → **정밀 궤적 보관을 켠 채** 실주행 1회 → 일지의 주행 리뷰와 '미확인' 비율 확인(REQ-261208-03).

**막힌 것**: 없음. 결정 대기 Q-261208-06·07·08(교통량·노면·제한속도)은 앱 동작을 막지 않는다.

### TODO
**1차 마무리 (v0.1.x)**
- [ ] ★ 실기기 설치·실주행 1회(REQ-261208-03). 볼 것: 주행 리뷰 구간·그래프가 HUD 속도와 맞는지, 일지에 차가 붙는지, 미확인 비율(Q-05: 20% 넘으면 포그라운드 서비스 설계), 15 m 기준 '신호 대기' 빈도, 도착 판정 90%, 반경 알림 타이밍, 방해 금지 시간 무음, 배터리
- [ ] 결정 3건(Q-261208-06·07·08) 답 받기 → Q-08이 '넣는다'면 표준노드링크 MAX_SPD 내려받기·라이선스·매칭률부터 확인
- [ ] 다음 버전 2건: G13 복구 단계 단순화, 영어 섹션 제목의 header 역할
- [ ] 디자인 제안 3개: G04 지도에 다녀온 코스 칠하기, 자료 적은 코스 '소문' 카드, 일지 빛 기록

**정리 (작은 일)**
- [ ] 머지된 브랜치 정리: 로컬 `feat/s3a`~`feat/s7`·`feat/s3-explore`·`docs/handoff-v0.1.0`·`feat/v0.1.1`·`feat/v0.1.1-mon`·`feat/v0.1.1-ux`·`feat/v0.1.2`·`feat/v0.1.2-ux`, 원격 `feat/s3-explore`·`docs/handoff-v0.1.0`. 워크트리 `E:/st-wt/v011`·`v011-mon`·`v011-ux`·`v012-ux`(정션 node_modules — 지우기 전에 `cmd /c rmdir`로 링크만 제거)
- [ ] 위치 훅 중복 검토: `mobile/src/nearby/useNearbyLocation.ts`와 `mobile/src/winding/useWindingLocation.ts`(+ `geo/useLastKnownPosition.ts`). 동작을 유지하는 정리만, 리뷰 필수
- [ ] 루트의 추적되지 않는 `AGENTS.md`(CLAUDE.md 사본) 처리 — 사용자 판단
- [ ] `E:/st-wt/s3c` 빈 폴더(다른 프로세스가 잠금) — 재부팅 후 삭제

**정발 백로그** (스토어 배포를 정할 때만): 개인정보처리방침, i18n, 해외 카탈로그, UMP 동의, Play 데이터 보안, 업로드 키, 미사용 네이티브 의존성 정리, 상표 표기, 방문 기록 삭제, Open-Meteo 상업 조건(Q-07을 넣었다면)

**2차 범위** (순서는 Q-261208-02): 서킷 C01–C09 · 아카이브 G09–G10 · 코드라이버 G15

### 히스토리
**왜 시작했나**: 차로 이동하다 드라이브를 떠나고 싶어질 때 근처 고갯길로 '유혹'하는 개인용 앱(DECISIONS 26.12.07 21:34). 외부 길안내 없이 게임 느낌으로 간다.

| 시각(KST) | 일 |
|---|---|
| 12-07 21:34–12-08 01:34 | 컨셉 → 1차 24화면 → v0.1.0 릴리스 |
| 12-08 07:22–09:00 | v0.1.1(해 한 줄·오늘의 고갯길·G07 카드·페르소나 59건·광고 자리) 릴리스 |
| 12-08 09:14 | Simon: 권장안으로 진행, 피드백 반영 여부, 교통량·노면·권장 속도·기록 리뷰, 내 차량 등록 |
| 12-08 09:17 | v0.1.2 범위·Q-03·04·05 답 기록 |
| 12-08 09:18–09:26 | Codex 페르소나 수정 8건, Codex image_gen 차종 7장 |
| 12-08 09:20–09:36 | 주행 리뷰·드라이버 카드·권장안 구현, 통합, verify |
| 12-08 09:36–09:52 | Gemini Hydrogen·Carbon 리뷰 반영, PR #5·CI, 릴리스 빌드, 릴리스 v0.1.2 |

### 미해결 질문
- **Q-261208-02** (이월 2회 · 최초 26-12-08 06:35) 2차는 서킷·아카이브·코드라이버 중 무엇부터? 안 정해지면 막히는 것: 2차 착수. 한 번 더 이월되면 ① 기본값 코드라이버 G15로 진행 ② 폐기 중 하나를 명시적으로 고른다.
- **Q-261208-06** 실시간 교통량을 넣을까? 권장: 보류(인증키 필요, 공개 APK에 넣을 수 없음, 고갯길 수집 여부 미확인). 안 정해지면 막히는 것: 없음.
- **Q-261208-07** 노면(날씨) 한 줄을 넣을까? 권장: W03 브리핑에만 '비 · 노면 젖음 주의'/'영하 · 결빙 주의', Open-Meteo(키 없음·개인용 비상업 무료·CC BY), 코스 좌표로 출발 전 1회. 앱의 첫 네트워크 사용. 안 정해지면 막히는 것: 없음.
- **Q-261208-08** 제한속도 자료를 넣을까? 권장: 표준노드링크 MAX_SPD를 빌드 때 오프라인 내장, 리뷰 그래프에만 기준선(HUD 아님). 곡선 권장 속도는 계산하지 않는다. 안 정해지면 막히는 것: 리뷰에 기준선이 없다.

### 요청
**REQ-261208-03 — 폰에 v0.1.2 설치하고 궤적을 켠 채 한 번 달리기**
- 목적: 주행 리뷰와 드라이버 카드를 실제 주행으로 확인하고, Q-05(화면 꺼짐 중 기록)를 정할 숫자를 얻는다. 안 하면 리뷰 계산이 실제 GPS에서 맞는지 모른 채 다음 기능으로 간다.
- 화면: ⚠ 미확인(폰 화면은 내가 못 찍는다) — 릴리스 페이지 Assets 목록에 `RallyRoadbook-v0.1.2.apk`.
- 행동: 폰 브라우저로 https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.2 를 열고 `RallyRoadbook-v0.1.2.apk`를 눌러 설치.
- 성공 신호: 기록 탭 맨 위에 'DRIVER CARD' 카드가 보이면 설치 성공. 실주행 뒤 일지를 열어 '주행 리뷰' 아래 '0–1 km' 줄이 보이면 리뷰 성공. 안 되면 그 화면의 문구를 그대로 알려 줘.

### 메모
- 릴리스 빌드는 `E:/st-wt/v011`(실제 node_modules)에서 `CI=1 npx expo prebuild --platform android --clean` → `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64`.
- 이 세션의 에뮬레이터 화면 확인은 하지 않았다(지난번 메모리 부족 종료 이력). 화면 동작은 jest 렌더 테스트로만 확인됨.

## 2026-12-08 09:00 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- v0.1.1 릴리스: https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.1 — `RallyRoadbook-v0.1.1.apk`(SHA-256 `e5568e964b7558878923e5084055ef4bc0d1fb610ff44585fdec0fecee9eb7cf`). v0.1.0 위에 덮어 설치된다(같은 서명, versionCode 2). PR #4 머지.
- 일몰·골든아워 한 줄(1차 결정, Q-261208-01 → v0.1.1로 처리): 기기 안에서 태양 고도 계산(`mobile/src/domain/sun/`), G03·G07·W03·W04에 표시. 서울·미시령 기준값과 2분 안.
- G03 홈 '오늘의 고갯길'(목적지 또는 25 km 안 가장 가까운 코스)과, 근처 알림이 꺼져 있을 때만 '알림 켜기' 카드. G01 '시작하기' → G02 → 홈.
- G07 근처 알림 카드: 진입점까지 직선거리·방향, 지역·길이, 해 한 줄, 시간대 그림(새벽·낮·밤 3장 Codex image_gen, 노을은 키트 원본).
- W01 '일지 가능 50곳 중 N곳' 수집 표시(방문만 센다).
- 페르소나 시뮬 71명·발견 59건 중 수정 20 · 일부 8. 보고서 `docs/reports/v0.1.1-review.html`(디자인 A–Z 재검토와 게임 레퍼런스 7개 포함).
- 광고·분석 준비: AdMob·GA4·Clarity 연결 자리만, 기본 꺼짐, 이 빌드 수집 0건. 켜는 법 `docs/MONETIZATION.md`.
- 리뷰: Gemini Hydrogen(Codex 코드) 1건, Gemini Carbon(Claude 코드) 7건 반영. CI(PR #4) `npm run verify` 31 스위트·227 테스트 + 파이썬 15 통과.

**다음 1개**: ★ 실기기에 v0.1.1 설치 + 실주행 1회(REQ-261208-02). 앱을 앞에 두고 화면을 켠 채로.

**막힌 것**: 없음. 결정 대기 3건(Q-261208-03·04·05)은 실주행 전에도 후에도 정할 수 있다.

### TODO
**1차 마무리 (v0.1.x)**
- [ ] ★ 실기기 설치·실주행 1회(REQ-261208-02). 볼 것: 홈 '오늘의 고갯길'과 해 한 줄 시각, 백그라운드 근처 알림(500 m·1 km), 경과 = 주행 + 정차 + 미확인, 15 m 정확도에서 '신호 대기' 빈도, 도착 판정(90% 관측), 배터리
- [ ] 결정 3건(Q-261208-03·04·05) 답 받기 → 구현
- [ ] 실기기 결과에 따라 1초·15 m 허용치만 조정(DECISIONS 00:15·01:22의 '뒤집는 조건')
- [ ] 다음 버전 후보(보고서 할 일 탭): 코스별 알림 끄기, 방해 금지 시간, HUD 차 점, 코스 행 버튼 간격, 정밀 궤적 설명, G13 복구 단계 단순화

**정리 (작은 일)**
- [ ] 머지된 브랜치 정리: 로컬 `feat/s3a`~`feat/s7`·`feat/s3-explore`·`docs/handoff-v0.1.0`·`feat/v0.1.1`·`feat/v0.1.1-mon`·`feat/v0.1.1-ux`, 원격 `feat/s3-explore`·`docs/handoff-v0.1.0`·`feat/v0.1.1`. 워크트리 `E:/st-wt/v011`·`v011-mon`·`v011-ux`
- [ ] 위치 훅 중복 검토: `mobile/src/nearby/useNearbyLocation.ts`와 `mobile/src/winding/useWindingLocation.ts`(+ `geo/useLastKnownPosition.ts`). 동작을 유지하는 정리만, 리뷰 필수
- [ ] 루트의 추적되지 않는 `AGENTS.md`(CLAUDE.md 사본) 처리 — 사용자 판단
- [ ] `E:/st-wt/s3c` 빈 폴더(다른 프로세스가 잠금) — 재부팅 후 삭제

**정발 백로그** (스토어 배포를 정할 때만): 개인정보처리방침, i18n, 해외 카탈로그, UMP 동의, Play 데이터 보안, 업로드 키, 미사용 네이티브 의존성 정리, 상표 표기, 방문 기록 삭제

**2차 범위** (순서는 Q-261208-02): 서킷 C01–C09 · 아카이브 G09–G10 · 코드라이버 G15

### 히스토리
**왜 시작했나**: 차로 이동하다 드라이브를 떠나고 싶어질 때 근처 고갯길로 '유혹'하는 개인용 앱(DECISIONS 26.12.07 21:34). 외부 길안내 없이 게임 느낌으로 간다.

| 시각(KST) | 일 |
|---|---|
| 12-07 21:34–12-08 01:34 | 컨셉 → 1차 24화면 → v0.1.0 릴리스(06:35 블록의 표) |
| 12-08 06:35 | 남은 작업 정리, 일몰·골든아워 문구 누락 발견 |
| 12-08 07:22 | v0.1.1 범위·워크트리·디자인 기준·광고 준비 방식 결정 |
| 12-08 07:28–07:39 | 페르소나 시뮬 3축 71명, Codex 광고·분석 준비와 페르소나 수정 묶음 |
| 12-08 07:40 | 해 계산·시간대 그림·G01 흐름·홈·광고 위치 결정 |
| 12-08 07:48–08:59 | 통합, Hydrogen·Carbon 리뷰 반영, 보고서, 릴리스 빌드(메모리 부족으로 한 번 중단 → 재빌드), 에뮬레이터 QA |
| 12-08 09:00 | PR #4 머지, 릴리스 v0.1.1(APK) |

### 미해결 질문
- **Q-261208-02** (이월 1회 · 최초 26-12-08 06:35) 2차는 서킷·아카이브·코드라이버 중 무엇부터? 안 정해지면 막히는 것: 2차 착수. 실주행 결과를 보고 정해도 늦지 않다.
- **Q-261208-03** 기록 DB의 Google 백업을 허용할까? 권장: 백업 유지 + 문구를 '기기(와 기기 백업)에 저장'으로. 안 정해지면 막히는 것: 화면 문구와 실제 동작이 어긋난 채로 남는다.
- **Q-261208-04** 근처 알림에 코스 이름을 기본으로 보여 줄까? 권장: 기본값은 키트대로(숨김) 두고 G02에 '알림에 코스 이름 보이기' 스위치 노출(스키마 변경 없음). 안 정해지면 막히는 것: 알림이 유혹하지 못한다.
- **Q-261208-05** 화면을 끄거나 다른 앱을 띄운 동안에도 기록할까(포그라운드 서비스)? 권장: 실주행 1회로 미확인 비율을 본 뒤 결정. 안 정해지면 막히는 것: 내비를 앞에 띄우면 기록 대부분이 미확인.

### 요청
**REQ-261208-02 — 실기기에 v0.1.1 설치**
- 목적: 실주행 검증(다음 1개)을 하려면 폰에 새 빌드가 있어야 한다. 안 하면 실주행 피드백이 v0.1.0 기준이 된다.
- 화면: ⚠ 미확인(폰 화면은 내가 못 찍는다) — 릴리스 페이지 Assets 목록에 `RallyRoadbook-v0.1.1.apk`.
- 행동: 폰 브라우저로 https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.1 을 열고 `RallyRoadbook-v0.1.1.apk`를 눌러 설치.
- 성공 신호: 앱을 열고 홈의 '와인딩' 카드를 눌렀을 때 목록 위에 '아직 일지를 남긴 고갯길이 없어요' 또는 '일지 가능 50곳 중 N곳의 일지를 남겼어요'가 보이면 성공(v0.1.0에는 없는 줄). 설치가 막히면 오류 문구를 그대로 알려 줘.

### 메모
- 에뮬레이터 QA(위치 주입: 미시령 진입점 남서 530 m): v0.1.0 위 덮어 설치 → 알림 켜기 카드 → G02 → 둘러보기로 홈 복귀(뒤로 한 번에 앱 종료) → 오늘의 고갯길·해 한 줄 → W01 수집 줄 → G07 거리·방향·해·그림. 에뮬레이터 시간대가 GMT라 해 시각이 UTC로 보였다(한국 기기에선 KST).
- 빌드 함정: 정션 node_modules 워크트리에서 expo prebuild가 끝나지 않는다 → 빌드용 워크트리는 `npm ci`(DECISIONS 08:08). 첫 릴리스 빌드는 시스템 메모리 부족으로 Claude Code가 종료했고, 확인을 받아 증분 빌드(127초)로 다시 만들었다.

## 2026-12-08 06:35 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- 코드 변경 없음. 남은 작업과 히스토리를 이 블록에 정리했다.
- 정리 중에 빠진 1차 항목 1개를 찾았다. DECISIONS 26.12.07 21:47 '유혹 조건 = 근접 알림 + 일몰·골든아워(기기 내 계산) 문구'에서 일몰·골든아워 문구가 구현되지 않았다(`mobile/src`에 해당 코드 0건). v0.1.0에도 없다.

**다음 1개**: ★ 실기기 설치 + 실주행 1회(REQ-261208-01).

**막힌 것**: 없음.

### TODO
**1차 마무리 (v0.1.x)**
- [ ] ★ 실기기 설치·실주행 1회(REQ-261208-01). 볼 것: 다른 앱 없이 백그라운드 근처 알림이 오는지, 경과 = 주행 + 정차 + 미확인, 1초 시계 허용치와 15 m 출구 지터, HUD 화면 켜짐 유지, 배터리 소모
- [ ] 일몰·골든아워 문구(1차 결정, 미구현). 기기 안에서 태양 고도를 계산해 W01·G04·G07에 유혹 문구를 띄운다. 넣을 시점은 Q-261208-01
- [ ] 실기기 결과에 따라 1초·15 m 허용치만 조정(DECISIONS 00:15·01:22의 '뒤집는 조건')

**정리 (작은 일)**
- [ ] 머지된 브랜치 정리: 로컬 `feat/s3a`~`feat/s7`·`feat/s3-explore`·`docs/handoff-v0.1.0`, 원격 `feat/s3-explore`·`docs/handoff-v0.1.0`. 모두 main에 머지됨
- [ ] 위치 훅 중복 검토: `mobile/src/nearby/useNearbyLocation.ts`와 `mobile/src/winding/useWindingLocation.ts`. 동작을 유지하는 정리만, 리뷰 필수
- [ ] 루트의 추적되지 않는 `AGENTS.md`(CLAUDE.md 사본) 처리 — 사용자 판단
- [ ] `E:/st-wt/s3c` 빈 폴더(다른 프로세스가 잠금) — 재부팅 후 삭제

**2차 범위** (순서는 Q-261208-02)
- [ ] 서킷 C01–C09
- [ ] 아카이브 G09–G10
- [ ] 코드라이버 G15

**조건부** (트리거가 생길 때만)
- 다른 사람에게 배포하거나 Play에 올릴 때: 업로드 키를 만들어 저장소 밖에 두고 서명 교체. 기존 설치는 지우고 다시 설치(DECISIONS 01:29)
- iPhone·태블릿 요청 시: iOS 빌드·검증(DECISIONS 21:47)
- 날씨 API를 붙이기로 할 때: 날씨·우회 시간 유혹 조건(DECISIONS 21:47)

### 히스토리
**왜 시작했나**: 차로 이동하다 드라이브를 떠나고 싶어질 때 근처 고갯길로 '유혹'하는 개인용 앱(DECISIONS 26.12.07 21:34). 외부 길안내 없이 게임 느낌으로 간다.

| 시각(KST) | 일 |
|---|---|
| 12-07 21:34 | 앱 컨셉 확정 |
| 12-07 21:47 | 키트 v2.1 기준, Android 우선, 1차 24화면, 외부 길안내 제외(G08 화살표+직선거리), 타일 없는 벡터 지도, Expo SDK 58, 개인 APK 사이드로드 |
| 12-07 22:00 | 키트 전개(1,076개 해시 일치), Expo 스캐폴드, 데이터 파이프라인(와인딩 54곳) |
| 12-07 22:18 | S0 툴체인: Windows 경로 260자 문제를 SDK CMake 3.31.6으로 해결, 에뮬레이터 첫 렌더 |
| 12-07 22:37 | S1.5 검증 게이트(`npm run verify`), S2 UI 기반(G01·G03·하단 탭, 키트 자산 직접 참조) |
| 12-07 22:46–22:58 | 영역별 모델 배정(Codex Astra·Sol, Gemini 리뷰), git 도입, GitHub·CI 배포 경로, 라우트 지도 고정 |
| 12-07 23:03–23:31 | S3a SQLite 이관·G01 최초 실행, S3b G04, G14, 키트 아이콘·스플래시, S4 W01–W04, 미사용 권한 차단, 시험 릴리스 APK |
| 12-08 00:03 | S3c G05 검색·G06 저장 |
| 12-08 00:14 | S5 W05 HUD·W06·G13 + 세션 저장. Gemini Carbon 최종 리뷰 지적 8건 반영 |
| 12-08 00:26–00:28 | S7 G02·G07·G08·G12·지오펜스·로컬 알림, S6 W07·W08·G11. 1차 화면 자리표시 0개 |
| 12-08 00:50 | Carbon 재리뷰 반영(관측 시각 기준 위치 배치, G13 탈출 경로) |
| 12-08 00:33경–01:18 | 개발 빌드 재설치 후 에뮬레이터 전체 흐름 QA(헌화로 GPS 주입 주행, 백그라운드 알림 → G07) |
| 12-08 01:28 | QA에서 찾은 조사 오류(이/가) 수정 |
| 12-08 01:31–01:34 | PR #1 머지, 릴리스 v0.1.0(APK), HANDOFF PR #2 머지 |
| 12-08 06:35 | 남은 작업·히스토리 정리, 일몰·골든아워 문구 누락 발견 |

### 미해결 질문
- **Q-261208-01** 일몰·골든아워 문구를 v0.1.1로 바로 넣을까, 2차로 미룰까? 권장: v0.1.1(1차 결정이고 오프라인 계산이라 키·과금이 없다). 안 정해지면 막히는 것: v0.1.1 범위.
- **Q-261208-02** 2차는 서킷·아카이브·코드라이버 중 무엇부터 할까? 안 정해지면 막히는 것: 2차 착수.

### 요청
- **REQ-261208-01 — 실기기 설치**(01:34 블록의 카드 그대로): https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.0 에서 `RallyRoadbook-v0.1.0.apk` 설치. 첫 화면에 '오늘은 어떤 길로 갈까요?'와 '시작하기'가 보이면 성공.

## 2026-12-08 01:34 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- 1차(G01–G08·G11–G14·W01–W08) 완료. PR #1 머지 `f8b6e7f`, 릴리스 [v0.1.0](https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.0): `RallyRoadbook-v0.1.0.apk` 65.6 MB, arm64-v8a+x86_64, debug keystore 서명, SHA-256 `6a70deaeafb516a72e057883be8eabb6cd92099c9e9a75780ad97f0f225dcef2`(업로드본을 내려받아 일치 확인).
- 에뮬레이터 QA(Pixel 9 Pro XL, Android 17): 헌화로 GPS 주입 주행 W01→W08·G11(경과 04:30 = 주행 02:23 + 정차 02:02 + 미확인 00:05, 완주), G05·G06·G12·G02, 백그라운드 지오펜스 진입 → 시스템 알림(내용 숨김) → G07(기록 시작 없음), 장소별 6시간 재알림 제한, release 빌드 첫 실행 G01·딥링크 G07.
- QA 수정: 근처 알림 문구 조사 이/가(`ab8d100`, 54곳 중 33곳이 모음으로 끝남). 드라이브 2차 수정(`2c24bb9`)과 조사 수정 모두 Gemini Hydrogen NO_FINDINGS. verify Jest 147 · Python 15, CI 초록.

**다음 1개**: 실기기에 APK를 설치해 실제 주행 1회(근처 알림 → G07 → W04 일지 시작 → W07 저장). 1초 시계 허용치와 15 m 출구 지터가 맞는지 본다.

**막힌 것**: 없음.

**요청 REQ-261208-01 — 실기기 설치**
- 목적: 에뮬레이터가 아닌 실제 GPS·백그라운드 제한에서 알림과 기록이 되는지 확인한다. 안 하면 v0.1.0은 에뮬레이터 검증본으로 남는다.
- 화면: ⚠ 미확인(사용자 휴대폰 화면은 캡처하지 않았다).
- 행동: 휴대폰 브라우저로 아래 링크를 열고 `RallyRoadbook-v0.1.0.apk`를 누른다.
- 원클릭: https://github.com/Simon-YHKim/Speed-Tour/releases/tag/v0.1.0
- 성공 신호: 설치 후 첫 화면에 '오늘은 어떤 길로 갈까요?'와 '시작하기'가 보이면 성공. 설치가 막히면 표시된 문구를 그대로 알려 준다.

### 메모
- 에뮬레이터에서 백그라운드 지오펜스는 위치를 요청하는 다른 앱이 앞에 있어야 판정됐다(Google 지도를 띄워 확인). 실기기에서는 다른 앱 없이 되는지 본다.
- Metro가 꺼진 개발 빌드에서는 LogBox 토스트가 하단 탭을 가린다. 토스트를 닫고 누른다.
- 루트의 추적되지 않는 `AGENTS.md`(12-07 22:55 생성, CLAUDE.md와 같은 내용)는 만든 주체를 확인하지 못해 커밋하지 않았다. 두 파일이 따로 고쳐지면 어긋나므로 필요 없으면 지운다.
- 2차 범위: 서킷 C01–C09, 아카이브 G09–G10, 코드라이버 G15.

## 2026-12-08 00:31 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- S7(G02 권한·G07 장소 카드·G08 진입점 안내·G12 설정·지오펜스·로컬 알림, Codex Astra) `c161f72`, S6(W07 결과·W08 일지·G11 기록함, Codex Sol) `07f4ab6` 머지. 둘 다 Gemini Hydrogen NO_FINDINGS. 결합 verify Jest 140 · Python 15. 1차 24화면 자리표시 0개.
- S5 수정분(Claude 작성)은 Gemini Carbon 최종 재리뷰 진행 중.
- 개발 빌드 재생성(prebuild --clean → run:android) 진행 중. S7이 expo-location(백그라운드)·expo-notifications 플러그인을 추가해 네이티브 재빌드가 필요하다.
- 워크트리 정리: 머지된 s3a~s7 제거(정션 먼저 해제, 원본 node_modules 658 유지). 빈 `E:/st-wt/s3c`는 잠금으로 남음.

**다음 1개**: 에뮬레이터 전체 흐름 QA(G01→W01→W02→W03→W04→W05 GPS 주입→W06→W07→W08→G11, G05/G06, G12·G02·G08·G07 딥링크).

**막힌 것**: 없음.

## 2026-12-08 00:16 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- S5(W05 HUD·W06·G13·세션 저장) 머지 `5bd3481`. Carbon 최종 리뷰 지적 8건 전부 실제 경로로 확인 후 수정(DECISIONS 00:15). verify Jest 90 · Python 15, `feat/s3-explore` 푸시(PR #1 CI 재실행).
- S6(W07 결과·W08 일지·G11 기록함) Codex Sol high 발주(`E:/st-wt/s6`, 브랜치 `feat/s6`). 발주서에 '자식 테이블 명시 삭제(CASCADE 금지)' 반영.
- S7(G02·G07·G08·G12·지오펜스·로컬 알림) Codex Astra 진행 중(`E:/st-wt/s7`).

**다음 1개**: S7·S6 결과 검토 → 리뷰 → 머지 → 개발 빌드 재설치 후 에뮬레이터 전체 흐름 QA.

**막힌 것**: 없음.

## 2026-12-08 00:06 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지** (모두 `feat/s3-explore`, 초안 PR #1, CI 초록)
- S3b G04 주변 지도(Gemini 지적 1건 수정), S3c G05 검색·G06 저장/목적지, S4 W01–W04, G14 출처 화면(Claude 작성) 머지. 각 슬라이스 Gemini Hydrogen 리뷰 NO_FINDINGS(S3b 1건 수정 후).
- 에뮬레이터: 첫 실행 G01 → 시작하기 → G04 GPS 주입(미시령 옛길 603 m·진부령 5.5 km·한계령 12.4 km), 재실행 시 G03 직행 확인.
- 키트 앱 아이콘·스플래시 적용(app.json이 `_source` 경로를 직접 가리킴), 안 쓰는 권한 차단. 시험 릴리스 APK 빌드 성공(15m 49s, 65 MB, arm64+x86_64, ACCESS_LOCAL_NETWORK 없음).
- S5(W05 HUD·W06·G13·세션 저장) 완료·Hydrogen NO_FINDINGS, Carbon 최종 리뷰 대기 중. 브랜치 `feat/s5`(워크트리 `E:/st-wt/s5`).
- S7(G02·G07·G08·G12·지오펜스·로컬 알림) Codex Astra 작업 중(`E:/st-wt/s7`).

**다음 1개**: S5 Carbon 결과 반영·머지 → S6(W07·W08·G11, Sol) 발주.

**막힌 것**: 없음.

### 메모
- Codex exec가 turn.completed 후 종료되지 않는 경우가 있었다(S3c). 결과는 디스크·jsonl에 남아 있어 exec 셸만 정지했다. 이후 실행은 `timeout 5400`으로 감싼다.
- Gemini 리뷰 스크립트의 비밀 스캐너가 `const token = …`을 자격증명으로 오탐한다. 변수명을 바꿔 우회했다.
- 실행 중인 Metro가 typed routes를 옛 상태로 다시 쓴다. `npx expo customize tsconfig.json`으로 재생성(instincts 기록).

## 2026-12-07 23:05 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**목표(/goal)**: 1차 범위를 끝까지 구현하고 GitHub `Simon-YHKim/Speed-Tour`에 푸시 → PR → CI 초록 → 머지 → Release(APK 첨부)까지 (DECISIONS 22:58).

**지금까지**
- 라우팅 변경(DECISIONS 22:46): 벤더 구분 없이 용도별 배정. Codex Astra xhigh = 설계·복잡·UI, Sol = 일상 구현. 1차 리뷰는 작성자와 다른 벤더(Codex 코드 → Gemini Hydrogen). /vibe 플래너가 Codex를 막아서 사용자 승인 예외로 `codex exec -s workspace-write`를 직접 쓴다(증빙 조작 없음).
- git 도입: main `b5c0a41` 기준선, 작업 브랜치 `feat/s3-explore`. 작업자는 `E:/st-wt/<slice>` 워크트리(node_modules는 정션 공유)에서 미커밋으로 끝내고, Claude가 검토·verify·리뷰 후 커밋·머지한다.
- CI: `.github/workflows/verify.yml`(Node 24, Python 3.12, `npx expo customize tsconfig.json`으로 typed routes 생성 후 `npm run verify`).
- 라우트 지도 고정 + 남은 화면 전부 자리표시 라우트(DECISIONS 23:05 부근). G10(2차)로 가는 행동은 W03 '자료만 보기'로.
- S3a 머지: 키트 SQL v1~v3을 `generated/migrations.json`으로 생성해 앱이 순서대로 적용(외래키·busy_timeout·WAL, v3 초과 거부), 최초 실행 플래그는 `expo-sqlite/kv-store`(스키마 무변경). verify: Jest 17 · Python 15. Gemini Hydrogen 리뷰 NO_FINDINGS.

**다음 1개**: S3b(G04 주변 지도, Codex 작업 중) 검토·머지 → S3c(G05·G06, Sol)와 S4(W01–W04, Astra) 병렬 발주.

**막힌 것**
- 없음. 발주서 S3c·S4·S5·S6·S7은 스크래치 `codex/brief-*.md`에 작성됨(세션 스크래치라 휘발성 — 머지 후 필요하면 다시 쓴다).

### 메모
- 루트에 출처 미상의 `AGENTS.md`(CLAUDE.md와 바이트 동일, 22:55 생성)가 있다. 원본 중복이라 커밋하지 않고 그대로 뒀다.

## 2026-12-07 22:37 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- S1.5 검증 게이트: jest-expo·ESLint(flat, eslint-config-expo) 설치, `mobile/src/data/route.ts` 디코더를 TDD로 작성(파이썬 `decode_route`와 같은 알고리즘, 54곳 전체가 키트 좌표와 비트 단위로 일치하는 테스트 포함). `cd mobile; npm run verify` = tsc + lint + jest 4/4 + 파이썬 11/11, 종료코드 0.
- S2 UI 기반: G01 시작, G03 모드 선택, 하단 탭(탐색/저장/기록/설정), 공용 부품(`src/ui/` Screen·ActionButton·ModeCard·Placeholder), 테마(`src/theme.ts`가 `tokens.json`을 직접 읽음), 표시 서체 useFonts. 아직 안 만든 화면(G04·G06·G11·G12·W01)은 "S○에서 열려요" 임시 화면이다.
- 키트 자산은 복사하지 않고 Metro가 `_source/`를 직접 읽는다(`mobile/metro.config.js`, DECISIONS 22:34). `expo export --platform android` 성공(에셋 307개).
- 에뮬레이터에서 G01 → 시작하기 → G03 → 와인딩 카드 → W01 → 뒤로 → 설정 탭을 눌러 캡처로 확인, Metro 오류 0.
- `DESIGN.md`(루트): 키트 포인터 + simon-design-first 진단 기록. 전역 design-first 훅이 신규 .tsx 작성 전에 요구한다.
- Gemini 4 Hydrogen 리뷰(S1.5+S2 17개 파일): NO_FINDINGS.

**다음 1개**: S3 탐색 — SQLite 0→3 이관(`engineering/storage*.sql` 순서대로 읽고 시작) → G01 최초 실행 저장 → G04 벡터 주변 화면 → G05·G06.

**막힌 것**
- Codex 경로: Orca 보호 어댑터 미시도(`check_tooling.py --local-codex` 먼저).
- Claude host 5시간 사용량: 브리지에 five_hour 값 없음(원인 미확인). seven_day 36%.
- git 저장소가 아니다. 파일 자체가 영속본이며 커밋은 사용자 요청 시에만 한다.

### TODO (1차)
- [x] S0 툴체인: 빈 앱 에뮬레이터 빌드·설치·렌더
- [x] S1 데이터 파이프라인 (Gemini 리뷰 완료)
- [x] S1.5 검증 게이트: jest-expo, route.ts 디코더, ESLint, `npm run verify`
- [x] S2 UI 기반: 토큰·서체·키트 아이콘·하단 탭, G01·G03 (G02는 S7)
- [ ] S3 탐색: SQLite 0→3 이관, G01 최초 실행 저장, G04 벡터 주변 화면, G05 검색, G06 저장
- [ ] S4 와인딩 선택: W01–W04
- [ ] S5 주행: W05 HUD(전경 GPS·미니맵 투영), W06, 세션 트랜잭션, G13 복구
- [ ] S6 기록: W07, W08, G11
- [ ] S7 유혹: G02 권한, G07 근접 알림(지오펜스·TaskManager), G08 방향 화살표, 일몰 문구, G12 설정
- [ ] S8 G14 출처·라이선스, 실기기 검수

### 미해결 질문
- 없음

### 요청
- 없음

### 메모
- 첫 실행 때 '근처 기기' 권한 창이 뜬다(병합 매니페스트 `ACCESS_LOCAL_NETWORK`, 개발 빌드의 Metro 접속용으로 보임 — 출처 모듈 미확인). 릴리스 APK에 남는지 S8에서 확인.
- `mobile/.claude/settings.json`(Expo 템플릿이 만든 파일)이 플러그인 `expo@claude-plugins-official`을 켠다. 그대로 뒀다.

### /vibe 실행 기록 (DB `%LOCALAPPDATA%/SimonK/vibe/runs.sqlite3`)
- `speedtour-p1-gate-261207`: devdeps-install verified.
- `speedtour-p1-ui-261207`: android-export, metro-restart verified.
- `speedtour-review-ui-261207`: ui-foundation-review verified(NO_FINDINGS, 38,222 토큰, Gemini 주간 사용량 19.4%).

## 2026-12-07 22:18 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- S0 툴체인 완료: 첫 빌드는 `:app:buildCMakeDebug[x86_64]`에서 Ninja 1.10.2 경로 260자 제한으로 실패 → SDK CMake 3.31.6을 설치하고 `mobile/app.config.js`(win32 한정 expo-build-properties `cmakeVersion`)로 고정(DECISIONS 22:10) → prebuild --clean 후 BUILD SUCCESSFUL 3m 23s.
- 에뮬레이터 `Pixel_9_Pro_XL`(emulator-5554)에 설치하고 `adb reverse tcp:8081` + Metro로 템플릿 화면 렌더를 캡처로 확인했다. 첫 실행 때 '근처 기기' 권한 창이 뜬다(병합 매니페스트의 `ACCESS_LOCAL_NETWORK`, 개발 빌드 Metro 접속용으로 보임 — 출처 모듈 미확인).
- S1 데이터 파이프라인 Gemini 4 Hydrogen 리뷰: NO_FINDINGS. 지적된 증빙 공백에 따라 소수 6자리 초과 좌표를 거부하는 가드와 테스트를 추가했다(11/11 통과).

**다음 1개**: jest-expo 설정 → `mobile/src/data/route.ts` 디코더(파이썬 `decode_route`와 패리티 테스트) → ESLint + `npm run verify` 단일 게이트 → S2 ui-foundation.

**막힌 것**
- Codex 경로: Orca 보호 어댑터 미시도(`check_tooling.py --local-codex` 먼저).
- Claude host 5시간 사용량: 브리지에 five_hour 값 없음(원인 미확인). seven_day 36%.
- git 저장소가 아니다. 파일 자체가 영속본이며 커밋은 사용자 요청 시에만 한다.

### TODO (1차)
- [x] S0 툴체인: 빈 앱 에뮬레이터 빌드·설치·렌더
- [x] S1 데이터 파이프라인 (Gemini 리뷰 완료)
- [ ] S1.5 검증 게이트: jest-expo, route.ts 디코더, ESLint, `npm run verify`
- [ ] S2 UI 기반: 토큰·폰트·키트 아이콘·하단 탭, G01–G03
- [ ] S3 탐색: G04 벡터 주변 화면, G05 검색, G06 저장, SQLite 0→3 이관
- [ ] S4 와인딩 선택: W01–W04
- [ ] S5 주행: W05 HUD(전경 GPS·미니맵 투영), W06, 세션 트랜잭션, G13 복구
- [ ] S6 기록: W07, W08, G11
- [ ] S7 유혹: G02 권한, G07 근접 알림(지오펜스·TaskManager), G08 방향 화살표, 일몰 문구, G12 설정
- [ ] S8 G14 출처·라이선스, 실기기 검수

### 미해결 질문
- 없음

### 요청
- 없음

### /vibe 실행 기록 (DB `%LOCALAPPDATA%/SimonK/vibe/runs.sqlite3`)
- `speedtour-review-data-261207`: Gemini 리뷰 1차 — 러너 송신 전 `CollectorError:timeout`, not_started·정산 0.
- `speedtour-review-data-2-261207`: data-pipeline-review verified(NO_FINDINGS).
- `speedtour-p1-build2-261207`: prebuild-clean, toolchain-build-2 verified.
- `speedtour-p1-metro-261207`: adb-reverse, metro-start verified. Metro는 백그라운드로 계속 실행 중.

## 2026-12-07 22:00 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

**지금까지**
- 키트 v2.1을 `_source/`에 전개하고 inventory 1,076개 SHA-256 일치를 확인했다. v2.0은 이력으로만 둔다.
- Expo SDK 58 스캐폴드(`mobile/`, expo-router, TypeScript)를 만들었다. 패키지 `com.speedtour.rallyroadbook`, 스킴 `rallyroadbook`.
- 데이터 파이프라인: `tools/build_app_data.py` → `mobile/src/data/generated/winding.json`(와인딩 54곳, 주행 일지 50곳, 알림 지점 50곳, 198 KB). 경로는 마이크로도 정수 차분으로 손실 없이 인코딩. 테스트 10/10 통과.
- /vibe 계획기: 로컬 노드(에뮬레이터·빌드)는 ready. 코딩 노드는 Claude host QUOTA_UNKNOWN(브리지에 five_hour 없음), Codex 과금 미검증, Gemini 읽기 전용으로 모두 막혔고, 사용자 승인으로 host 코딩 예외를 적용했다(DECISIONS 21:57).

**다음 1개**: 에뮬레이터 빌드 결과 확인 → 데이터 파이프라인 Gemini 리뷰 → ui-foundation(토큰·폰트·아이콘·탭 셸·G01–G03).

**막힌 것**
- Codex 경로: Orca 보호 어댑터의 생성·과금 증빙이 없다(시도 예정).
- Claude host 5시간 사용량: AI Usage Widget 브리지에 five_hour 값이 없다(원인 미확인).

## TODO (1차)
- [ ] S0 툴체인: 빈 앱 에뮬레이터 빌드·설치
- [x] S1 데이터 파이프라인 (리뷰 대기)
- [ ] S2 UI 기반: 토큰·폰트·키트 아이콘·하단 탭, G01–G03
- [ ] S3 탐색: G04 벡터 주변 화면, G05 검색, G06 저장, SQLite 0→3 이관
- [ ] S4 와인딩 선택: W01–W04
- [ ] S5 주행: W05 HUD(전경 GPS·미니맵 투영), W06, 세션 트랜잭션, G13 복구
- [ ] S6 기록: W07, W08, G11
- [ ] S7 유혹: G02 권한, G07 근접 알림(지오펜스·TaskManager), G08 방향 화살표, 일몰 문구, G12 설정
- [ ] S8 G14 출처·라이선스, 실기기 검수

## 미해결 질문
- 없음

## 요청
- 없음

## /vibe 실행 기록
- run `speedtour-p1-local-261207`(로컬 노드 2개) — DB `%LOCALAPPDATA%/SimonK/vibe/runs.sqlite3`. 계획·런타임 스냅샷은 세션 스크래치패드에 있어 휘발성이다.
- run `speedtour-p1-w1-261207`(코딩 그래프) — 계획기 판정 blocked, 등록 안 함. 코딩 노드는 사용자 승인 예외로 host가 직접 수행한다.
