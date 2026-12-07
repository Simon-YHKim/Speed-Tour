# RallyRoadbook / Arcade Edition 2.1 · 코드라이버

압축을 풀고 **START_HERE.html**을 연다. 설계 → 시안 → 개발 인수 순으로 읽을 수 있다. 새 코딩 세션에는 이 ZIP 전체와 CODING_PROMPT.md를 전달한다.

| 폴더 | 내용 |
|---|---|
| design | 32개 화면 설계도와 실제 화면 스타일의 HTML 도감, 36개 PNG 시안, 핵심 시안 모음, 화면별 JSON, 디자인 토큰 |
| assets/kit | 63개 기능 아이콘, 26개 HUD·조작 부품, 브랜드 3종. 92개 SVG, 276개 투명 PNG, 화면별 대응표, 오프라인 부품 도감, Metro 레지스트리 |
| assets/course-shapes | 561개 선택 화면용 SVG 코스 실루엣, 도형별 출처 및 고정 key 레지스트리 |
| assets/art, type, audio | 원본 일러스트 3장과 WebP, 숫자·단위 서체 TTF/WOFF2, 오리지널 WAV 8개 |
| assets/platform, motion, haptics | iOS/Android 앱·알림 아이콘과 Expo 예시, 모션·진동 설정 |
| data | 전체 카탈로그, GPS 장소·실제 선형, 근접 알림 지점, 계측선 상태, v2 분류 색인, 출처 |
| engineering, tests | 동작·권한·계측·복구 명세, SQLite 0→1→2→3 이관, 실행 가능한 데이터 및 계측 검사, 화면 렌더링 검수 결과 |
| inventory.json | 파일별 바이트 수와 SHA-256. inventory.json 자체는 대상에서 제외한다. |

**서킷**은 폐쇄 시설 이용과 레이아웃을 확인해 주행한다. 현장 HUD와 랩 계측을 독립시킨다. 현재 인제 풀·북은 참고 계측, 남은 프리뷰이며, 방문 목적지와 계측선은 구분한다. **와인딩 로드**는 진출입 방향과 경로 안내, 정차/이동/미확인을 포함한 드라이브 일지를 제공한다. 역사·가상 코스는 아카이브에서 원래 자료의 지리 검증 수준에 맞춰 보여준다.

HTML은 오프라인에서 열 수 있는 설계 시연이다. 연락처·계정·위치 권한이나 서버 연결이 필요하지 않다. 실제 모바일 알림·GPS·현장 게이트 검증은 구현 단계의 인수 조건이다. 타이밍이나 앱 배포가 완료됐다는 의미로 해석하지 않는다. 지리 데이터에는 기존 2026-12-07 스냅샷을 사용했고, 자료 원본·저작자·라이선스는 data/ATTRIBUTION.md 및 각 레코드에 있다.

SEGA의 Initial D Arcade Stage Ver.3(2004) 코스 선택과 방향 선택 방식을 시각적으로 참고했다. 앱에 사용하는 새 일러스트·글꼴·효과음·UI 로고와 별개로, 작품명과 서킷명은 카탈로그 식별에 쓰인다. 원작의 화면 캡처, 효과음, 캐릭터 자산은 디자인 키트에 포함하지 않았다.

## 2.1에서 바로 열어볼 곳

전체 화면 설계도는 G15 코드라이버 설정·미리듣기에서 열린다. 상단의 ‘전체 325개 코스 찾기’를 누르면 이니셜 D, Gran Turismo, F1 및 국내 코스를 한 카탈로그에서 검색할 수 있다. 인제는 풀·북·남 레이아웃을 각각 선택하고, 미시령은 A→B와 B→A에서 같은 굽이의 좌우와 순서를 비교한다. 분류와 도면은 2026-12-07 기존 조사본이다.

도형을 확보한 201개 항목은 GPS 선형 보유 137개와 도면만 보유한 64개다. 561개 레이아웃 중 GPS·복원 선형은 155개, 도면만 있는 레이아웃은 406개다. 550개 선형에서 추출한 검토 후보는 총 9,769개다. 나머지 11개 레이아웃도 도형과 함께 표시한다. 도형 없는 124개 항목은 실제 핀만 있는 82개, 설명만 있는 42개로 나눴다. 현장 음성 안내로 승인한 노트 팩은 0개다.

- engineering/codriver.md 및 engineering/course-note-coverage.md에 노트 시점·기기 복구·전체 범위가 있다.
- data/codriver-catalog.json, data/codriver-candidates.json은 전수 자료다. tools/build_course_notes.py로 같은 원본에서 재생성할 수 있다.
- data/pacenotes-demo.json, data/pacenotes-demo.schema.json은 조작 학습용 3개 프로필이다. 전체 카탈로그나 현장용 노트의 대체 데이터로 쓰지 않는다.
- tests/verify-codriver.py, tests/verify-course-notes.py, tests/verify-note-storage.py를 패키지 루트에서 실행한다.
