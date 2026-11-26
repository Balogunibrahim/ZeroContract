// Metro config. The app reuses the web app's pure business logic from
// ../src (decision D1) instead of copying it, so formulas cannot drift.
// mobile/node_modules is searched for packages imported from ../src. The
// shared modules import no packages at all (tests/shared.test.ts), so the
// web app's own React or Supabase copies can never reach the native app.
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const webSrc = path.resolve(projectRoot, "../src");

const config = getDefaultConfig(projectRoot);
config.watchFolders = [...(config.watchFolders ?? []), webSrc];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];

module.exports = config;
