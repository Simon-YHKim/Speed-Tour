# 햅틱 매핑

events.json은 OS 명칭과 호출 시점을 연결하는 구현 계약이다. iOS 키는 의미 이름이며 실제 구현에서 UISelectionFeedbackGenerator, UIImpactFeedbackGenerator, UINotificationFeedbackGenerator 또는 Expo Haptics 대응 메서드에 연결한다. Android 키는 HapticFeedbackConstants의 의미 이름이며 기기·API가 지원하는 경우에만 호출한다. 지원하지 않는 기기는 효과를 생략한다. 임의 길이 진동으로 대체하지 않는다.

초기에는 선택·확정·정차 상태에서의 준비·저장만 짧은 피드백을 준다. 저장 직후 화면 재진입으로 같은 효과를 다시 호출하지 않는다. 별도 햅틱 복제가 없는 OS 알림, 기기의 진동 차단, 앱의 진동 끄기, 주행 중 억제 순서를 적용한다. 전경에서 사용할 강도는 시스템 프리셋 한 단계로 유지한다.
