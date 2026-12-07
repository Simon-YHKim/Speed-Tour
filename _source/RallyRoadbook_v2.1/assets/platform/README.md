# 앱 아이콘과 기기 설정

R의 오른쪽 다리로 이어지는 도로 리본과 왼쪽의 서킷 청색, 오른쪽의 와인딩 주황색이 두 모드를 나타낸다. 모든 외곽과 패임은 master의 편집 가능한 SVG에 있다. iOS의 둥근 모서리와 Android의 기기별 마스크는 시스템이 적용한다.

| 대상 | 사용할 파일 | 배치 |
|---|---|---|
| iOS / Xcode | ios/AppIcon.appiconset | iOS 앱의 Assets.xcassets에 병합하고 AppIcon 세트를 선택한다. 1024 정사각 RGB 원본은 투명 영역이 없다. Universal single-size 아이콘 세트를 지원하는 도구 기준이다 |
| Android / 네이티브 | android/res | 앱 모듈의 src/main/res에 복사한다. AndroidManifest의 application icon과 roundIcon에 @mipmap/rr_launcher를 지정한다. API 26+ 적응형 전경·단색 배경, 33+ 테마 단색, 기타 기기는 밀도별 PNG를 참조한다 |
| Android / 알림 | android/res/drawable-*/rr_notification.png | 알림 빌더의 smallIcon을 R.drawable.rr_notification으로 지정한다. 투명 바탕과 흰 실루엣으로만 구성되어 OS가 색을 입힌다 |
| Expo 개발 빌드 | expo/config-fragment.json, expo/*.png | 저장소 루트에 assets/가 있게 복사하고 기존 app.json의 expo 블록에 필드 단위로 병합한다. plugins 배열에 expo-notifications가 이미 있으면 동일 항목의 옵션을 합친다. 새 개발 빌드에서 런처·알림을 확인한다 |

배경색은 #101722, 전경 PNG는 432×432 크기다. 런처 그림과 알림 실루엣은 별도로 제작해 작은 크기에서도 R의 외곽을 유지한다. 코스 출발점·계측 지점 마커로는 지도 전용 심볼을 쓴다.
