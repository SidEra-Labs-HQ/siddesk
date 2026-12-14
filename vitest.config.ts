import { defineConfig } from "vitest/config";

// Unit tests run in plain Node: the modules under test only use Web APIs that Node 22 has
// (crypto.subtle, crypto.getRandomValues, Intl, URL, TextEncoder, Request/Response).
// Modules that need the Workers runtime (HTMLRewriter, D1) are not imported by the tests.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    restoreMocks: true,
    unstubGlobals: true,
  },
});
