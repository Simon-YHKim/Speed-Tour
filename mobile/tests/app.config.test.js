const appConfig = require('../app.config');

const keys = ['ADMOB_ANDROID_APP_ID', 'FIREBASE_GOOGLE_SERVICES_FILE', 'CLARITY_PROJECT_ID'];
const config = { plugins: ['expo-router'], android: { package: 'example.app' }, extra: { existing: true } };
const off = { ads: false, analytics: false, clarity: false };
let saved;

beforeEach(() => {
  saved = keys.map(key => process.env[key]);
  for (const key of keys) delete process.env[key];
});

afterEach(() => {
  keys.forEach((key, index) => {
    if (saved[index] === undefined) delete process.env[key];
    else process.env[key] = saved[index];
  });
});

it('preserves the base plugins and Android config when the environment is empty', () => {
  const resolve = jest.fn();
  expect(appConfig({ config }, resolve)).toEqual({
    ...config,
    plugins: ['expo-router', ['expo-build-properties', { android: process.platform === 'win32' ? { cmakeVersion: '3.31.6' } : {} }]],
    extra: { existing: true, monetization: off },
  });
  expect(resolve).not.toHaveBeenCalled();
});

it('configures AdMob with delayed measurement when its app ID and package are present', () => {
  const androidAppId = 'ca-app-pub-xxx~xxx';
  process.env.ADMOB_ANDROID_APP_ID = androidAppId;
  const resolve = jest.fn(() => 'mock-package');
  const result = appConfig({ config }, resolve);
  expect(resolve).toHaveBeenCalledWith('react-native-google-mobile-ads');
  expect(result.plugins).toContainEqual(['react-native-google-mobile-ads', { androidAppId, delayAppMeasurementInit: true }]);
  expect(result.extra.monetization).toEqual({ ...off, ads: true });
});

it('leaves every feature off when the corresponding package is missing', () => {
  const defaults = appConfig({ config });
  for (const key of keys) process.env[key] = 'placeholder';
  const missing = () => { throw new Error('missing package'); };
  expect(appConfig({ config }, missing)).toEqual(defaults);
});

it('adds Firebase plugins in order and exposes the Clarity project for autolinking', () => {
  process.env.FIREBASE_GOOGLE_SERVICES_FILE = './google-services.json';
  process.env.CLARITY_PROJECT_ID = 'example-project';
  const result = appConfig({ config }, () => 'mock-package');
  expect(result.plugins.slice(2)).toEqual(['@react-native-firebase/app', '@react-native-firebase/analytics']);
  expect(result.android).toEqual({ ...config.android, googleServicesFile: './google-services.json' });
  expect(result.extra.monetization).toEqual({ ...off, analytics: true, clarity: true, clarityProjectId: 'example-project' });
});
