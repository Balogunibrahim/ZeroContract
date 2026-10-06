import { defineConfig } from "vitest/config";

// Kept separate from vite.config.js so tests don't load the PWA plugin.
export default defineConfig({
  // Same JSX handling as the app (React automatic runtime) for render tests.
  esbuild: { jsx: "automatic" },
  test: {
    include: ["tests/**/*.test.{js,jsx,ts}"],
    environment: "node",
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
