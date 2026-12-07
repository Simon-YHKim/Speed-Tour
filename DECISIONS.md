# DECISIONS — Speed Tour

> append-only. 1줄 = `YY.MM.DD HH:MM · 결정 · 이유 · 뒤집는 조건`

26.12.07 21:34 · 앱 컨셉: 차로 이동하다 드라이브를 떠나고 싶어질 때 사용자를 '유혹'하는 개인용 앱 · 사용자가 직접 정한 제품 목표 · 사용자가 컨셉을 바꿀 때
26.12.07 21:47 · 기준 자료 = RallyRoadbook_Codriver_DesignKit_v2.1.zip (`_source/`에 보관·전개, 읽기 전용). v2.0(Arcade_DesignKit_v2.0.zip)은 이력으로만 둔다 · v2.1 = v2.0 + 파일 12개 추가·삭제 0, inventory.json 1,076개 SHA-256 일치 확인 · 새 판본 키트를 받을 때
26.12.07 21:47 · 플랫폼 = Android 휴대폰 우선. iOS·태블릿은 2차 · 사용자 결정 · 사용자가 iPhone·태블릿을 요청할 때
26.12.07 21:47 · 1차 범위 = 와인딩 + 주변 + 근접 알림: G01–G08, G11–G14, W01–W08 (24화면). 서킷 C01–C09, 아카이브 G09–G10, 코드라이버 G15는 2차 이후 · 유혹 컨셉에 직결되는 부분 우선(사용자 동의). G11–G14(기록함·설정·복구·출처)는 빠지면 앱이 성립하지 않아 권장안에 추가 · 1차 실기기 검증이 끝나거나 사용자가 범위를 바꿀 때
26.12.07 21:47 · 외부 길안내 연결 제외. G08은 진입점 방향 화살표 + 직선거리 표시(게임식)로 축소 · 사용자: 게임 느낌 우선, 길안내 불필요 · 실제 길찾기가 필요해질 때
26.12.07 21:47 · 지도 = 지도 타일 없이 자체 벡터 렌더(키트 G04·W05와 같은 격자 + 코스 선형). Google Maps SDK는 보류 · 키트 설계와 일치, 게임 느낌, API 키·과금 0 · 실제 도로 배경이 필요하다고 판단될 때(API 키·과금 조건을 문서로 확인한 뒤)
26.12.07 21:47 · 유혹 조건 = 키트의 진입점 근접 알림(기본 1 km) + 일몰·골든아워(기기 내 계산) 문구. 날씨·우회 시간은 2차 · 오프라인·키 없이 되는 것부터 · 날씨 API를 붙이기로 할 때
26.12.07 21:47 · 스택 = React Native + TypeScript + Expo SDK 58(Context7 문서 확인) 개발 빌드, expo-router, npm, 로컬 빌드(npx expo run:android) · 키트의 API 계약이 Expo 기준, 로컬에 Android SDK·JDK 17·adb 확인 · 로컬 빌드가 막힐 때 EAS 검토
26.12.07 21:47 · 배포 = 개인 APK 사이드로드, 스토어 배포 안 함 · 개인 앱. 이니셜 D·GT 명칭과 아케이드 화면 참고로 생기는 상표 이슈를 피함 · 스토어 배포를 원하면 상표 검토 선행
26.12.07 21:47 · 저장소 구조 = 루트에 문서 · `_source/`(키트 원본) · `mobile/`(Expo 앱) · `tools/`(키트→앱 데이터 생성 스크립트). 앱 데이터는 `_source`에서 스크립트로 생성하고 손으로 고치지 않는다 · 원본 하나 + 생성 스크립트 원칙 · 구조가 막힐 때
26.12.07 21:52 · 작업 방식 = /vibe 스킬로 진행(스킬 탐색·런타임 수집·계획기·run_state 기록) · 사용자 지시 · 사용자가 철회할 때
26.12.07 21:57 · /vibe 코딩 경로 예외 허용: 이 세션(Claude Opus 5.5 host)이 1차 구현 코딩을 맡는다. 계획기의 QUOTA_UNKNOWN(브리지에 five_hour 없음, seven_day 36% 관측)은 사용자 승인 예외로 처리하고 런타임 증빙은 조작하지 않는다. Codex(Orca 보호 어댑터) 증빙 확보도 시도한다. 리뷰는 다른 벤더인 Gemini(agy-brief) · 사용자: "모든 경로를 뚫어. 허용해." · 사용자가 철회하거나 seven_day 85% 이상이 관측될 때
26.12.07 22:10 · Windows 빌드는 SDK CMake 3.31.6(Ninja 1.12.1)을 쓴다. `mobile/app.config.js`에서 win32일 때만 expo-build-properties `cmakeVersion`을 지정하고, 전역 `%USERPROFILE%\.gradle\gradle.properties`는 건드리지 않는다 · 기본 CMake 3.22.1의 Ninja 1.10.2가 329자 경로에서 "Filename longer than 260 characters"로 실패. 해결법은 docs.expo.dev/troubleshooting/windows-long-paths 기준 · Expo가 기본 CMake를 올리거나 빌드 경로가 바뀔 때
26.12.07 22:34 · 키트 자산(아이콘·사진·서체·토큰)은 mobile/로 복사하지 않고 Metro가 `_source/`를 그대로 읽는다. `mobile/metro.config.js`에 watchFolders `../_source`와 resolver.nodeModulesPaths `mobile/node_modules`를 둔다 · 원본은 하나(§0-2), 복사 스크립트가 필요 없다. on-demand 파일시스템만으로는 해석 실패, 위 두 설정 후 `expo export --platform android` 성공(에셋 307개) · EAS 클라우드 빌드처럼 `_source/`가 빌드 입력에 없거나 release 빌드에서 자산 경로 문제가 생길 때
26.12.07 22:34 · `DESIGN.md`(루트)는 키트를 가리키는 포인터와 simon-design-first 진단 기록만 둔다. 색·간격 값은 옮기지 않고 앱은 `design/tokens.json`을 직접 읽는다 · 전역 design-first 훅 요건을 채우면서 원본 중복을 막는다 · 키트 밖의 디자인 결정이 생겨 기록할 자리가 필요할 때
26.12.07 22:34 · G03 서킷 카드는 와인딩과 같은 크기로 두고 '다음 업데이트에서 열려요'로 비활성 표시한다 · screens.json G03 "두 카테고리를 같은 위계로 표시" + 1차 범위에서 서킷 제외(21:47) · 서킷(C01–C09) 착수 시
26.12.07 22:34 · 표시 서체는 `useFonts({ RoadbookRelay })`로 런타임에 읽고 실패해도 앱을 연다 · 키트 `assets/type/README.md` 지시, 네이티브 재빌드 불필요 · 첫 프레임 서체 깜빡임이 보이면 expo-font config plugin으로 바꾼다
26.12.07 22:34 · G01 최초 실행 여부 저장은 S3(SQLite)로 미루고, 그때까지 앱은 매번 G01에서 시작한다 · 플래그 하나 때문에 저장 의존성을 먼저 들이지 않는다 · S3 착수 시
26.12.07 22:46 · 벤더 구분 없이 /vibe 과업 순위표(D-127)와 벤더 균형(D-141)대로 영역별로 배정한다. Codex(GPT-6.2 Astra·Sol)도 코딩을 맡는다: 설계·복잡 구현·UI 설계는 Astra xhigh, 일상 구현·정리는 Sol, 1차 리뷰는 작성자와 다른 벤더(Codex 작성분은 Gemini Hydrogen), 최종 리뷰는 Carbon 또는 Claude. Claude host는 조정·통합·검증 게이트·에뮬레이터 확인을 맡는다. 계획기가 Codex 경로를 막는 사유(generation-probe·model-billing·model-quota-binding·task-policy 증빙 없음, Orca 네이티브 준비 미구현)는 사용자 승인 예외로 처리하고 증빙은 조작하지 않는다. 실행은 `codex exec -s workspace-write`(ChatGPT 로그인, API 키 환경변수 없음 확인) · 사용자: "gpt 쪽이 usage가 많이 남아… 벤더 구분 말고 모두 영역별로 용도에 따라 잘 활용해줘". 관측 22:44: Codex 주간 10%(크레딧 0, spend control 미도달), Gemini 20.4%, Claude 7일 36% · 사용자가 철회할 때, 또는 어느 벤더든 85% 이상이 관측되면 그 벤더만 뺀다
26.12.07 22:46 · 저장소를 git으로 초기화하고 현재 상태를 main 기준 커밋으로 남긴다. 다른 에이전트의 편집은 작업 브랜치/작업트리에서 하고 Claude가 diff를 검토해 합친다 · 두 번째 에이전트가 파일을 고치므로 되돌릴 기준점이 필요하다(전역 §3 "git이 없으면 되돌릴 수 없다"), 전역 §0-1 "커밋까지 해야 남은 것" · 사용자가 git을 원하지 않을 때
26.12.07 22:58 · 최종 배포는 GitHub `Simon-YHKim/Speed-Tour`(PUBLIC, 비어 있음)로 한다: 작업 브랜치 푸시 → PR → GitHub Actions `verify`(tsc·lint·jest·파이썬 테스트) 초록 → main 머지 → GitHub Release에 APK 첨부. APK는 로컬 Gradle release 빌드이고 서명은 Expo 생성 android/의 기본 디버그 키스토어를 쓴다(개인 사이드로드용, 키스토어·시크릿을 커밋하지 않는다). 공개 저장소라 키트 `_source/`(사진·서체·데이터, 출처·라이선스 포함)도 공개된다. 커밋 작성자 메일은 GitHub noreply · 사용자 /goal "깃허브에 푸시 머지 릴리즈 해줘. apk 형태로" · 스토어 배포나 업데이트 서명 연속성이 필요해지면 전용 키스토어를 GitHub Secrets/.env로 둔다
