// Extends app.json. On Windows, use SDK CMake 3.31.6 (Ninja 1.12.1): Ninja 1.10.2 in the
// default CMake 3.22.1 fails with "Filename longer than 260 characters".
// https://docs.expo.dev/troubleshooting/windows-long-paths/
const isWindows = process.platform === "win32";

function hasPackage(name, resolve) {
  try {
    resolve(name);
    return true;
  } catch {
    return false;
  }
}

module.exports = ({ config }, resolve = require.resolve) => {
  const androidAppId = process.env.ADMOB_ANDROID_APP_ID?.trim();
  const googleServicesFile = process.env.FIREBASE_GOOGLE_SERVICES_FILE?.trim();
  const clarityProjectId = process.env.CLARITY_PROJECT_ID?.trim();
  const ads = !!androidAppId && hasPackage("react-native-google-mobile-ads", resolve);
  const analytics = !!googleServicesFile
    && hasPackage("@react-native-firebase/app", resolve)
    && hasPackage("@react-native-firebase/analytics", resolve);
  const clarity = !!clarityProjectId && hasPackage("@microsoft/react-native-clarity", resolve);

  const plugins = [
    ...(config.plugins ?? []),
    ["expo-build-properties", { android: isWindows ? { cmakeVersion: "3.31.6" } : {} }],
  ];
  if (ads) plugins.push(["react-native-google-mobile-ads", { androidAppId, delayAppMeasurementInit: true }]);
  if (analytics) plugins.push("@react-native-firebase/app", "@react-native-firebase/analytics");

  // Clarity uses native autolinking and does not require an Expo config plugin.
  return {
    ...config,
    ...(analytics ? { android: { ...config.android, googleServicesFile } } : {}),
    plugins,
    extra: {
      ...config.extra,
      monetization: { ads, analytics, clarity, ...(clarity ? { clarityProjectId } : {}) },
    },
  };
};
