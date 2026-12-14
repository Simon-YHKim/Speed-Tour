# 스피드 투어 (Speed Tour)

주변 드라이브 코스와 서킷을 찾고, 기기에 주행 일지를 남기는 개인용 Android 앱입니다. Expo SDK 58을 사용합니다.

Speed Tour의 [오프라인 지도와 ITS 중계 설정](../docs/LOCAL_MAP_AND_ITS.md)을 참고하세요.

## Season Mosaic 이용 순서

- 탐색에서 위치를 허용하거나 지역을 직접 고릅니다. 50 km 안의 목록은 지도 확대와 별개입니다. 기존 `/nearby` 링크는 `/explore?type=winding&view=list`로 이어집니다.
- 사진은 상세 정보, **코스 브리핑**은 오늘의 조건을 엽니다. 저장은 여러 곳에, **이번 목적지로**는 한 곳에 적용합니다. 방향 화면은 방위와 직선거리를 보여줍니다.
- **기록 준비**에서 현재 위치와 정차, 미완료 일지, 차량을 확인합니다. 직접 **일지 시작**을 눌러야 기록합니다. 저장이 실패하면 그 화면에서 **다시 저장**하세요. 앱을 종료하면 기기에 마지막으로 저장된 시점까지만 복구됩니다.
- 서킷은 선택한 레이아웃별로 현장 HUD와 임시 계측 지원을 표시합니다. 인제 남 코스는 도면 전용입니다. 모의 체험과 코드라이버 정차 연습은 일지를 만들지 않습니다.
- [디자인 기준](../DESIGN.md) · [대표 이미지와 Barlow 서체](assets/mosaic/README.md)

## 수록 범위와 검색

- v2.1 원본 325개 항목은 **탐색 → 아카이브**에서 찾습니다. 201개에 도면 561개가 있고, 124개는 도면 없이 자료를 제공합니다. GPS 경로 원본 155개의 ID는 아카이브 도면에 연결됩니다.
- **지도 탐색**은 와인딩 54곳과 서킷 60곳을 다룹니다. 나머지 211개는 아카이브에서만 열람합니다. 검색 화면에서 전체 아카이브를 열면 입력한 검색어가 이어집니다. 저장 여부와 현장 GPS 필터는 아카이브에 적용하지 않습니다.
- 와인딩 50곳에는 일지를 남길 수 있습니다. 나머지 4곳은 열람 전용입니다. 서킷 5곳의 7개 레이아웃이 HUD 대상입니다. 도면이 있어도 기록을 지원하지 않는 구간이 있습니다.
- 0.2.1부터 앱 이름과 아이콘은 스피드 투어로 표시합니다. 기존 앱을 업데이트할 수 있도록 Android 패키지명, 링크 스킴, 알림 채널 ID, 데이터베이스 이름을 유지합니다.

## 사용과 검증

- 위치를 허용하지 않아도 탐색에서 미시령 옛길·한계령·광덕고개를 고르거나 지역을 검색할 수 있습니다. 직접 선택한 지점은 거리의 기준입니다. 실제 기기 위치는 GPS 수신 후에만 사용합니다.
- 와인딩에서는 브리핑에서 방향과 일몰 정보를 확인하고 정차 후 일지를 시작합니다. 진입점 안내는 직선 방향과 거리만 제공합니다. 공도 화면에서는 랩이나 순위를 표시하지 않습니다.
- 아카이브에서 도면과 출처를 봅니다. 도면과 GPS 주행 경로는 별도 데이터입니다. 서킷에서 인제 스피디움 풀·북을 선택하면 위치 권한 없는 모의 체험을 열 수 있습니다. 체험과 코드라이버 연습은 주행 세션을 생성하지 않습니다.
- **설정 → 코드라이버 설정·미리듣기**에서 정차 중에 합성 노트 6개를 연습합니다. ‘음성 + 화면’과 ‘짧게’를 고르면 ‘리듬 듣기’와 ‘기본음 듣기’로 같은 말을 비교합니다. 연속 굽이는 한 호흡에 읽고, 헤어핀은 코너 번호 뒤에서 쉽니다. 단어 위치를 제공하는 음성 엔진에서는 읽는 굽이에 밑줄이 표시됩니다.
- ‘가리고 듣기’로 화살표와 자막을 숨기고, 안내가 끝나면 ‘다시 듣기’ 또는 ‘답 보기’를 선택합니다. 한국어 음성이 없으면 자막을 다시 표시합니다. ‘문장형’도 비교할 수 있습니다. 표현 선택은 연습 화면을 나가면 초기화되며 실주행 중에는 안내하지 않습니다.
- **와인딩 → 현장 준비 → 코드라이버 무음 검증**은 처음에는 꺼져 있습니다. 정차 중 휴대폰을 세워 화면이 차 안쪽을 향하게 고정하고, 새 일지를 시작할 때만 켭니다. 정밀 궤적 보관과 별개입니다. 주행 중 방향이나 속도를 지시하지 않습니다.
- 일지를 저장한 직후 **드라이브 결과**에서 경과 시간, 예고 문구, 시간 부족, 센서 사용 횟수를 봅니다. 코스 좌표에서 찾은 굽이는 검증 후보입니다. 앱 종료·새 일지 시작 시 결과가 사라지며, 원시 센서값은 저장하거나 전송하지 않습니다. 복구한 일지에는 자동으로 켜지지 않습니다.
- Android에서 센서가 없거나 거치 각도가 바뀌면 GPS만 사용합니다. 신호 단절을 센서로 채우지 않습니다. 호출 시점은 와인딩 설정의 늦게·보통·일찍(4·6·9초)을 사용하고 짧은 문구와 출력 지연에 3.7초를 가정합니다. 센서 모듈이 추가되어 이전 APK에서는 네이티브 재빌드가 필요합니다. [검증 방법과 남은 항목](../docs/TODO.md)
- 실제 서킷에서는 폐쇄 운영과 참가 허가를 확인하고, 현장의 정밀 위치가 잡힌 뒤 시작합니다. 인제 풀·북은 별도 동의 시 임시 계측선을 사용하며 GPS 참고 랩만 저장합니다. 피트 레인 자료는 [OpenStreetMap way 677355827 v5](https://www.openstreetmap.org/way/677355827/history/5)에서 순서대로 추출한 [ODbL 1.0](https://www.openstreetmap.org/copyright) 좌표입니다.
- 계측선이 없는 나머지 주행 후보는 세션 시간만 기록합니다. 인제 남 코스는 도면만 볼 수 있습니다. 화면을 떠나면 위치 수신과 진행 중인 랩을 중단합니다. 앱이 종료된 경우 기록 탭의 서킷 기록에서 최종 저장 시점까지 보존할 수 있습니다.
- 새 체크아웃에서는 저장소 루트에서 `python -B tools/build_app_data.py`를 실행하고, `mobile`에서 `npm ci`, `npm run verify` 순으로 확인합니다. 네이티브 모듈을 변경하면 Android 앱을 다시 빌드합니다. 현재 Android release 구성은 로컬 테스트 키로 서명합니다.
- 코스 진행은 원본 위치가 확인될 때만 갱신합니다. 임시 랩은 Expo 위치 관측 시각을 세션의 단조 시간으로 환산합니다. 기준 시계가 바뀌거나 수신이 끊기면 임의로 연결하지 않습니다. 실측 계측선 검증과 개인 최고 기록 승격 조건은 [키트 계측 기준](../_source/RallyRoadbook_v2.1/engineering/timing.md)을 따릅니다.


## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
