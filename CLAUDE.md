# Speed Tour — RallyRoadbook (Android 개인 앱)

드라이브를 떠나고 싶을 때 근처 고갯길로 '유혹'하는 개인용 펀드라이빙 앱. 설계 기준은 `_source/RallyRoadbook_v2.1/`(디자인 키트 v2.1)이다.

## 세션 시작 시 읽는 고정 목록
1. `docs/HANDOFF.md` — 현재 상태·다음 1개·막힌 것 (상태는 여기에만 둔다. STATE.md는 만들지 않는다)
2. `DECISIONS.md` — 확정 사항 (append-only)
3. 작업할 화면의 `_source/RallyRoadbook_v2.1/design/screens.json` 항목

## 조건부 참조
- 근접 알림·지오펜스·권한을 건드리기 전에 `_source/RallyRoadbook_v2.1/engineering/nearby.md`를 읽는다.
- 주행 HUD·세션·기록을 건드리기 전에 `engineering/behavior.md` §4·§6과 `engineering/integration.md`를 읽는다.
- SQLite 스키마를 건드리기 전에 `engineering/storage.sql` → `storage-v2.sql` → `storage-v3.sql` 순서를 읽는다.
- 앱 데이터 범위를 바꾸기 전에 `data/CLASSIFICATION.md`를 읽는다.
- Expo·React Native API를 쓰기 전에 SDK 58 문서를 확인한다(`mobile/AGENTS.md`). 기억으로 쓰지 않는다.
- 화면 UI를 만들기 전에 `DESIGN.md`와 해당 화면의 `design/screenshots/<ID>-*.png`를 본다. 기존 부품(`mobile/src/ui/`)과 `mobile/src/theme.ts`를 먼저 쓴다.

## 1차 범위 (DECISIONS.md 26.12.07 21:47)
G01–G08, G11–G14, W01–W08. 서킷 C01–C09, 아카이브 G09–G10, 코드라이버 G15는 2차. 외부 길안내 없음(G08은 방향 화살표+직선거리). 지도 타일 없이 벡터 렌더.

## 규칙
- `_source/`는 읽기 전용. 앱 데이터는 `python tools/build_app_data.py`로 생성하고 `mobile/src/data/generated/`를 손으로 고치지 않는다.
- 키트 자산(아이콘·사진·서체·토큰)은 `mobile/`로 복사하지 않는다. `mobile/src/kit.ts`·`theme.ts`가 `_source/`에서 직접 가져온다(`mobile/metro.config.js`).
- 가짜 속도·위치로 보간하지 않는다. GPS 신호가 없으면 '—'와 '신호 대기'로 표시한다. 공도 모드에는 랩·순위를 띄우지 않는다.
- 역방향(B→A)은 데이터에 허용 표시가 있을 때만 제공한다. 현재 데이터에는 없다.
- 운전 중 조작은 최소로 한다. 알림 탭만으로 기록을 시작하지 않는다.
- 시크릿 없음(지도 API 키를 쓰지 않는다). 키가 필요해지면 `.env`에 두고 커밋하지 않는다.
- 작업은 /vibe로 진행한다. 코드 리뷰는 다른 벤더(Gemini agy-brief)가 맡는다.

## 명령 (PowerShell 5.1: `&&` 대신 줄을 나누거나 `;`)
```
python tools/build_app_data.py                 # 키트 → 앱 데이터 생성
python -B -m unittest discover -s tools/tests  # 데이터 파이프라인 테스트
cd mobile; npm run verify                      # tsc + lint + jest + 파이썬 테스트(단일 게이트)
cd mobile; npx expo run:android                # 개발 빌드 설치(에뮬레이터 Pixel_9_Pro_XL 또는 실기기)
cd mobile; npx expo start                      # Metro 개발 서버
```
패키지 설치는 `npx expo install <pkg>`로 한다(SDK 호환 버전). `android/`는 CNG 생성물이라 손대지 않는다(gitignore).
