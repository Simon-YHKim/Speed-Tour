// Extends app.json. On Windows, use SDK CMake 3.31.6 (Ninja 1.12.1): Ninja 1.10.2 in the
// default CMake 3.22.1 fails with "Filename longer than 260 characters".
// https://docs.expo.dev/troubleshooting/windows-long-paths/
const isWindows = process.platform === "win32";

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ["expo-build-properties", { android: isWindows ? { cmakeVersion: "3.31.6" } : {} }],
  ],
});
