# RallyRoadbook 광고·사용 통계 활성화 절차

## 현재 개인용 Android 빌드

AdMob·GA4·Clarity 수집과 광고 요청은 0건이다. 세 SDK가 설치되어 있지 않고, 기본 빌드 플래그와 로컬 동의는 모두 꺼져 있다. 배너 슬롯은 공간을 차지하지 않고 설정의 `사용 통계·광고`도 표시되지 않는다.

Expo 설정은 환경변수와 해당 패키지가 모두 있을 때만 기능을 켠다. 로컬 동의는 기기에 저장한다. GA4와 Clarity에는 사용 통계 동의를, AdMob에는 광고 동의를 적용한다. 현재 호출 지점은 루트의 화면 전환뿐이다. 화면 이름은 고정된 목록에서 고르며, URL의 코스·일지 ID와 쿼리는 보내지 않는다. 이벤트에 코스를 넣을 때는 `publicCourseId()`로 공개 카탈로그 ID를 확인한다. 위치·거리·속도·주행 시간·메모·기기 식별자·자유 입력은 앱 이벤트에 넣지 않는다.

## 활성화할 때만 진행

아래 명령은 `mobile/`에서 실행한다. `.env.example`을 `.env`로 복사하고 선택한 SDK 항목만 채운다. 앱 ID와 프로젝트 ID는 빌드에 포함되는 값이다. 콘솔 계정 키나 토큰은 입력하지 않는다. 설치 뒤에는 환경변수만 비워도 SDK가 네이티브 자동 연결로 남을 수 있다. 수집 0건인 배포본으로 되돌리려면 세 SDK가 없는 의존성으로 CNG와 앱을 다시 빌드한다. [Expo 앱 설정](https://docs.expo.dev/workflow/configuration/)

### AdMob

1. AdMob 콘솔에서 Android 앱과 배너 광고 단위를 만든다. `.env`의 `ADMOB_ANDROID_APP_ID`에는 `~`가 들어간 **앱 ID**를 넣는다. 앱 설정이 Expo 플러그인에 `androidAppId`와 `delayAppMeasurementInit: true`를 전달한다.
2. `npx expo install react-native-google-mobile-ads`를 실행한다.
3. 아래 코드로 `src/ads/providers.ts`를 `providers.tsx`로 교체한다. `prepareAds()`는 설정에서 광고 동의가 저장된 뒤 사용자가 직접 실행하는 동작에 연결한다. 이미 동의한 경우에도 앱을 새로 열 때 첫 광고 요청 전에 같은 동작을 제공한다. 그러면 UMP가 필요한 상황에서 설정 화면 위에서만 열린다. 실제 광고 단위 ID는 테스트와 정책 확인을 마친 뒤 `TestIds.BANNER`와 교체한다. [Invertase UMP 절차](https://docs.page/invertase/react-native-google-mobile-ads/european-user-consent) · [배너 사용법](https://docs.page/invertase/react-native-google-mobile-ads/ad-formats)

```tsx
import { useSyncExternalStore } from 'react';
import mobileAds, { AdsConsent, BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';
import { getConsent, subscribeConsent } from '@/telemetry/consent';
import { monetization } from '@/telemetry/flags';

let ready = false;
let preparing: Promise<void> | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = () => ready;
function setReady(value: boolean) {
  ready = value;
  for (const listener of listeners) listener();
}
subscribeConsent(() => { if (!getConsent()?.ads) setReady(false); });

export async function prepareAds() {
  if (!monetization.ads || !getConsent()?.ads || ready) return;
  preparing ??= (async () => {
    const consent = getConsent();
    await AdsConsent.gatherConsent();
    const { canRequestAds } = await AdsConsent.getConsentInfo();
    if (!canRequestAds || !consent?.ads || getConsent() !== consent) return;
    await mobileAds().initialize();
    setReady(getConsent() === consent);
  })().finally(() => { preparing = undefined; });
  await preparing;
}

function TestBanner() {
  const canRequest = useSyncExternalStore(subscribe, snapshot, snapshot);
  return canRequest ? <BannerAd unitId={TestIds.BANNER} size={BannerAdSize.BANNER} /> : null;
}

export const adProviders = { Banner: TestBanner };
```

EEA 등 Google의 사용자 동의 정책 적용 지역은 AdMob `Privacy & messaging`에서 UMP 메시지를 구성한다. 앱 스위치와 UMP는 별개다. UMP 결과는 앱 저장소에 복제하지 않고 해당 실행에서 확인한다. 게시 전 UMP가 요구하는 광고 개인정보 옵션 진입과 철회를 구현하고, 변경 뒤 배너를 언마운트하고 동의를 다시 평가한다. 동의 실패 시 위 예시는 해당 실행에서 배너를 준비하지 않는다. [Google UMP 가이드](https://developers.google.com/admob/android/privacy)

### Google Analytics for Firebase (GA4)

1. Firebase에서 Google Analytics를 켠 프로젝트와 앱 패키지 `com.speedtour.rallyroadbook`을 등록한다. 내려받은 `google-services.json`을 예를 들어 `mobile/.env.firebase/google-services.json`에 둔다. `.env.firebase/`는 루트 `.gitignore`의 `.env.*` 규칙에 포함된다. `.env`에 `FIREBASE_GOOGLE_SERVICES_FILE=./.env.firebase/google-services.json`을 설정한다.
2. `npx expo install @react-native-firebase/app @react-native-firebase/analytics`를 실행한다. 설정은 `android.googleServicesFile`과 두 플러그인을 순서대로 넣는다. iOS 지원 시 별도의 `GoogleService-Info.plist`, `ios.googleServicesFile`과 `expo-build-properties`의 `ios.useFrameworks: "dynamic"`을 구성한다. [React Native Firebase Expo 설치](https://rnfirebase.io/#expo)
3. 첫 네이티브 빌드 전에 `mobile/firebase.json`에 아래 설정을 넣는다. SDK 자동 화면 보고를 꺼서 앱의 고정 화면 이름으로만 기록한다. [자동 수집·화면 보고 설정](https://rnfirebase.io/analytics/usage#firebasejson)

```json
{
  "react-native": {
    "analytics_auto_collection_enabled": false,
    "google_analytics_automatic_screen_reporting_enabled": false
  }
}
```

4. `src/telemetry/providers.ts`에 아래 제공자를 등록한다. `start`는 동의 후 최초 1회 호출되고, 수집 토글은 동의 변경을 반영한다. Firebase의 수집 토글은 앱 실행 간에 유지되므로 첫 실행, 재실행, 철회 직후 종료를 각각 검증한다. [화면 이벤트](https://rnfirebase.io/analytics/screen-tracking) · [수집 상태 저장](https://firebase.google.com/docs/reference/android/com/google/firebase/analytics/FirebaseAnalytics#setAnalyticsCollectionEnabled(boolean))

```ts
import { getAnalytics, logEvent, logScreenView, setAnalyticsCollectionEnabled } from '@react-native-firebase/analytics';
import type { TelemetryProvider } from './index';

const firebase: TelemetryProvider = {
  name: 'analytics',
  async start() {},
  async setCollectionEnabled(on) { await setAnalyticsCollectionEnabled(getAnalytics(), on); },
  async screen(name) { await logScreenView(getAnalytics(), { screen_name: name }); },
  async track({ name, params }) {
    if (name !== 'screen_view') await logEvent(getAnalytics(), name, params);
  },
};

export const telemetryProviders: TelemetryProvider[] = [firebase];
```

### Microsoft Clarity

1. Clarity에서 모바일 프로젝트를 만들고 `.env`에 `CLARITY_PROJECT_ID`를 설정한다. `npx expo install @microsoft/react-native-clarity`를 실행한다. 네이티브 자동 연결을 사용한다. [Microsoft React Native 설치](https://learn.microsoft.com/en-us/clarity/mobile-sdk/react-native-sdk)
2. 프로젝트에서 Strict 마스킹을 설정한다. 위치, 일지, 검색 입력, 주행 화면은 세션에 담기지 않도록 화면 캡처 제한을 구성하고, 화면 전환 중에도 내용이 수집되지 않는지 확인한다. **일시 정지·재개·화면 이름 지정은 설치된 패키지의 타입 정의에서 확인한다(verify against the installed package's type definitions).** 사용 통계 철회 시 수집·업로드를 중단하는 방식도 확인한다. [마스킹](https://learn.microsoft.com/ko-kr/clarity/mobile-sdk/clarity-sdk-masking) · [캡처 규칙](https://learn.microsoft.com/en-us/clarity/mobile-sdk/sdk-data-capture-rules)
3. `src/telemetry/providers.ts`에 아래 팩터리를 추가한다. 두 콜백은 확인한 패키지 API로 구현한 뒤 연결하고, `telemetryProviders`에 반환값을 추가한다. 초기화 직후부터 캡처 제한을 보장할 수 있는 구성에서 등록한다. Clarity에는 앱 이벤트 페이로드를 전달하지 않는다.

```ts
import * as Clarity from '@microsoft/react-native-clarity';
import { monetization } from './flags';
import type { TelemetryProvider } from './index'; // Already present if Firebase is registered.

function createClarity(
  setRecording: (on: boolean) => Promise<void>,
  setScreenName: (name: string) => void,
): TelemetryProvider {
  let initialized = false;
  return {
    name: 'clarity',
    async start() {},
    async setCollectionEnabled(on) {
      if (on && !initialized) {
        if (!monetization.clarityProjectId) return;
        Clarity.initialize(monetization.clarityProjectId, {});
        initialized = true;
      }
      if (initialized) await setRecording(on);
    },
    track() {},
    screen: setScreenName,
  };
}
```

### Android 네이티브 재빌드

`npx expo config --type public`로 플래그를, `npx expo config --type prebuild`로 플러그인과 Firebase 경로를 확인한다. 기존 생성물이 있는 경우 `npx expo prebuild --platform android`로 설정을 반영한 뒤 `npx expo run:android`로 빌드한다. 생성된 `android/`는 직접 수정하지 않는다. Expo Go와 JS 업데이트만으로는 새 네이티브 SDK를 실행할 수 없다. [Expo 개발 빌드](https://docs.expo.dev/develop/development-builds/introduction/)

## 배너 배치

기록함(G11, `/records`), 일지 상세(W08, `/journal/<id>`), 오프라인 자료(G14, `/sources`)에 인라인 배너만 둔다. 시작·주행·주행 준비·안내·장소·복구·권한·근접 알림을 포함한 나머지 경로에서는 배너를 표시하지 않는다. 전면·앱 열기·보상형 광고는 조작 영역과 필수 정보를 가릴 수 있어 금지한다.

## 외부 데이터와 상업 이용 (광고를 켜기 전에 확인)

광고가 붙으면 앱은 상업 이용이다. 아래 외부 데이터는 그 기준으로 골랐다(DECISIONS 26.12.08 10:17). 광고를 켜기 전에 각 줄의 '남은 확인'을 끝낸다.

| 데이터 | 쓰는 곳 | 조건(확인 26-12-08) | 남은 확인 |
|---|---|---|---|
| MET Norway Locationforecast 2.0 | W03 도로 상황의 날씨 | NLOD 2.0 · CC BY 4.0, 광고 수익 앱 허용(공식 FAQ). 키 없음. 앱을 식별하는 User-Agent 필수, `Expires`까지 재요청 금지, 좌표 소수 4자리 | 약관은 모바일 앱 직접 호출 대신 중계 서버를 권한다(트래픽이 많으면 필수). 사용자가 늘면 캐시 중계 서버로 옮긴다. 실기기에서 User-Agent가 실제로 바뀌는지 |
| 국가교통정보센터 표준노드링크 | 주행 리뷰 제한속도 점선, 교통량 링크 매칭 | 공공데이터포털 '이용허락범위 제한 없음'. 로그인 없이 내려받음 | ITS 저작권 안내의 '수익 목적은 사전 협의' 문구가 이 자료에도 걸리는지 국가교통정보센터에 문의 |
| 국가교통정보센터 실시간 교통소통정보 API | W03 도로 상황의 교통량 | 이메일 간편 가입 뒤 신청 즉시 발급(2026-12-08 확인). 개발용 월 100건, 운영용 월 1,000건(서비스별 사용 목적 입력). 계정당 키 1개. 공공데이터포털 '이용허락범위 제한 없음' | 상업 이용·출처 표기 문의. 키는 공개 APK에 넣을 수 없으므로 정발 때는 키를 숨기는 중계 서버가 필요(지금은 개인 키를 설정에 입력). 정발 때 운영용으로 바꾸기. 오류 4005는 '인증키 오류' |

Open-Meteo 무료 API는 비상업 전용이라 쓰지 않는다. 기상청 단기예보는 상업 이용이 되지만(공공누리 1유형) 서비스 키가 필요해 중계 서버 없이는 쓰지 않는다.

## Play Console에 게시할 때

- 앱이 위치 권한으로 얻은 위치와 정밀 궤적은 기기 안에서만 쓴다. 날씨·교통 조회는 사용자가 고를 때 코스 좌표(사용자 위치 아님)를 MET Norway·국가교통정보센터로 보낸다. SDK가 IP 등으로 추정하는 대략적 위치와 앱의 위치 권한·백그라운드 위치 사용 신고는 각각 확인한다. [Play 데이터 보안 양식](https://support.google.com/googleplay/android-developer/answer/10787469)
- 광고·분석 SDK를 활성화하면 SDK가 기기 또는 기타 ID를 수집할 수 있다. 설치 버전과 구성에 맞춰 광고·분석 목적, 앱 상호작용, 진단, 대략적 위치, 수집·공유 여부, 동의에 따른 선택 가능 여부, 전송 암호화와 삭제 요청을 확인한다. `익명 사용 통계` 스위치로도 전송될 수 있는 SDK 식별자는 개인정보처리방침과 동의 설명에 명시한다. [AdMob 데이터 공개](https://developers.google.com/admob/android/privacy/play-data-disclosure) · [GA4 데이터 공개](https://support.google.com/analytics/answer/11582702) · [Clarity 데이터 공개](https://learn.microsoft.com/en-us/clarity/mobile-sdk/sdk-google-playstore-privacy-guidance)

## 아직 검증하지 않은 항목

실제 SDK 설치·실기기 네이티브 빌드, AdMob 테스트 요청과 EEA UMP, GA4 DebugView와 철회 후 전송 중단, Clarity 패키지의 제어 API·마스킹·전환 중 유출 여부, Play Console 신고 내용은 활성화할 때 검증한다. AdMob과 GA4를 함께 쓸 경우 자동 측정 이벤트와 동의 간섭도 확인한다.
