import { defineConfig } from "vite-plus";

// lint と fmt の設定はルートの vite.config.ts だけに書く（ADR-092）。
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      reporter: ["text", "html", "clover", "json"],
      // 全体の下限。perFile はファイルごとの下限で、全 package で共通の値にする（ADR-076、lint/workspace-layout.test.js）。
      thresholds: { branches: 90, lines: 98, perFile: { branches: 60, lines: 65 } },
    },
  },
});
