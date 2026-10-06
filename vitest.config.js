import { defineConfig } from "vitest/config";

// Kept separate from vite.config.js so tests don't load the PWA plugin.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.{js,ts}"],
    environment: "node",
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
