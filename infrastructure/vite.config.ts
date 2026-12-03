import { defineConfig } from "vite-plus";

// frontend/ の下にないので、frontend/vite.config.ts の lint と fmt を読まない。整形と型検査と既定の lint だけを自分で設定する。
// 理由と範囲は docs/frontend/lint-config.md の「frontend の外の infrastructure」にある。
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
