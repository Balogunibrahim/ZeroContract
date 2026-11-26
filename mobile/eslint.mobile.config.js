// Named eslint.mobile.config.js (not eslint.config.js) so the web app's ESLint,
// which looks for the nearest eslint.config.* file, never loads it.
// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["node_modules/*", ".expo/*", "dist/*", "ios/*", "android/*"] },
]);
