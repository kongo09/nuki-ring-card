import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
  version: string;
};

export default defineConfig({
  define: {
    __VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    // File change events do not cross the Windows-to-container mount.
    watch: { usePolling: true, interval: 300 },
  },
  build: {
    // One self-contained module, named after the repository so the Marketplace
    // finds it without a "filename" in hacs.json.
    lib: {
      entry: "src/nuki-ring-card.ts",
      formats: ["es"],
      fileName: () => "nuki-ring-card.js",
    },
    outDir: "dist",
    target: "es2022",
  },
  test: {
    environment: "happy-dom",
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Types only: nothing to run.
      exclude: ["src/types.ts"],
      reporter: ["text", "html", "lcov"],
      // The gate (PLAN.md, phase 7). `npm run check` and CI fail below it.
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
