import { defineConfig } from "vite-plus";

// frontend/ の workspace の外にあるので、ルートの vite.config.ts の lint と fmt を読まない。
// CDK の宣言的な長い constructor に、アプリ向けの厳しい規則は合わないので、整形と型検査と既定の lint だけにする。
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
