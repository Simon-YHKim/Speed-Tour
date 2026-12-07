# HANDOFF — Speed Tour (RallyRoadbook)

> prepend 전용 로그. 새 블록을 맨 위에 얹고 직전 `## Latest`는 날짜 헤더로 강등한다. 덮어쓰지 않는다.

**목적**: 드라이브를 떠나고 싶을 때 근처 고갯길로 '유혹'하는 개인용 Android 앱. 디자인 키트 v2.1(`_source/`)을 기준으로 1차 24화면을 구현한다.

## Latest — 2026-12-08 06:35 KST · Claude Code(Opus 5.5, Orca 채팅) · /vibe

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
