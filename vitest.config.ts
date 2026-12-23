import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (p: string) => fileURLToPath(new URL(`packages/${p}/src/index.ts`, import.meta.url));
export default defineConfig({
  resolve: { alias: { "@skein/core": src("core"), "@skein/mcp": src("mcp") } },
  test: { include: ["tests/**/*.test.ts"], globalSetup: ["tests/setup.ts"], testTimeout: 120_000 },
});
