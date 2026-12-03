import { defineConfig } from "vite-plus";

// frontend/ の下にないので、frontend/vite.config.ts の lint と fmt を読まない。範囲は docs/frontend/lint-config.md にある。
export default defineConfig({
  fmt: { sortImports: true },
  lint: { options: { typeAware: true, typeCheck: true } },
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text", "html", "clover", "json"],
      thresholds: { branches: 90, lines: 98, perFile: { branches: 60, lines: 65 } },
    },
  },
});
