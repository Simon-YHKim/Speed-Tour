# DESIGN — 스피드 투어 (Speed Tour)

앱에는 한글 이름 **스피드 투어**, 영문 표기 **SPEED TOUR**와 금색·아이보리 ST 심벌을 쓴다. 앱 전용 심벌은 `mobile/assets/brand/`에 있다. 원본 키트의 이름과 저작자 표기는 유지한다.

## 현재 Android 디자인 · Season Mosaic

2026-12-15 디자인 전달서의 48번 시안을 적용했다. [앱 토큰](mobile/src/theme.ts)은 원본 키트에서 간격·글자 크기·기본색·최소 터치 영역을 읽고, 패널·구분선·보조 글자·선택 색상을 맞춘다. 영문과 숫자는 [Barlow Condensed Bold](mobile/assets/mosaic/README.md), 한글은 Android 기본 서체를 사용한다.

- 탐색은 지도와 선택한 장소 한 곳을 보여준다. 수동 기준과 기기 위치를 표시하고, 범위와 지도 축척을 구분한다.
- 주요 버튼은 골드 바탕에 어두운 글자, 보조 버튼은 직각 테두리를 쓴다. 선택 여부는 이름, 체크 표시, 밑줄과 접근성 상태로 함께 전달한다.
- 대표 그림은 길이나 차량의 현재 상태를 증명하지 않는다. 선형과 도면은 기존 생성 자료에서 읽는다.
- 주행 중에는 신호 상태와 측정 가능 여부를 우선 표시한다. 공도의 일지와 서킷의 선택적 임시 계측을 구분한다.

## 이전 기준 · RallyRoadbook v2.1

아래 경로는 읽기 전용 `_source/RallyRoadbook_v2.1/` 기준이다. 기존의 진단 기록과 색상 대비 수치는 12월 7일 시안에 해당한다.

## 원본 위치
| 무엇 | 경로 |
|---|---|
| 토큰(색·간격·서체 크기·최소 터치 영역) | `design/tokens.json` |
| 화면 명세(진입·동작·상태·인수 기준·레이아웃) | `design/screens.json` |
| 시안 캡처(시각 검수 기준) | `design/screenshots/*.png`, `design/SCREEN_GALLERY.html` |
| 아이콘·HUD·브랜드 부품, 화면별 부품 | `assets/kit/`(registry.ts, manifest.json, screen-bindings.json) |
| 표시 서체 Roadbook Relay Oblique | `assets/type/` |
| 사진 | `assets/art/` |

## simon-design-first 진단 (2026-12-07 22:28 KST)
- 누가 보나: Simon 본인 1명. 개인용 Android 앱이다.
- 목적: 이동 중 근처 고갯길로 드라이브를 떠나게 '유혹'한다.
- 톤: 아케이드 게임 느낌(사용자 지시 "게임같은 느낌만 나면 좋을 듯"). 키트가 이 톤을 이미 구현했다.
- 레퍼런스: 외부 사이트 대신 키트 시안 캡처를 기준으로 쓴다. 새 방향을 탐색하지 않는다.
- 서체: 키트 지정을 따른다. 표시용은 Roadbook Relay Oblique(숫자·영문 대문자만 지원), 한글 본문은 시스템 한글 산세리프.
- AI slop 점검: 키트 자체가 정한 요소(카드 좌측 카테고리 색 띠, 6색 팔레트)는 사용자 디자인이므로 유지한다. 키트에 없는 이모지 아이콘·그라데이션·바운스 이징은 넣지 않는다.

## 원본 키트 접근성 확인
- 대비(WCAG): paper/base 15.9, mutedText/base 10.4, ink/shared 13.9, ink/winding 8.7, ink/circuit 10.6, ink/disabled 5.4, paper/panel 14.1. 전부 AA 4.5 이상이다.
- 터치 영역: Android 최소 48dp(`tokens.minTarget.android`).
- 장식 아이콘은 스크린리더에서 숨기고 버튼에 한국어 이름을 준다.
- 사용 불가 상태는 색만으로 표시하지 않는다. 문구를 함께 바꾼다.
- 표시 서체를 불러오지 못해도 조작은 시스템 서체로 동작한다(`assets/type/README.md`).
