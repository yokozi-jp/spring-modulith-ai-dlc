import { defineConfig, devices } from "@playwright/test";

import { authFile, isCI, webOrigin } from "./e2e/support/environment";

const mobileSpec = /mobile\.spec\.ts$/u;

export default defineConfig({
  testDir: "e2e",
  // 実行順への依存を早く見つけるため、ファイル内のテストも並列に実行する。workers は既定値のまま指定しない。
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: webOrigin,
    locale: "ja-JP",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    { name: "setup", testMatch: /\.setup\.ts$/u, use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium",
      testMatch: /\.spec\.ts$/u,
      testIgnore: mobileSpec,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: authFile },
    },
    // 幅だけを変えて同じ画面を開く。devices の端末は使わない（isMobile は viewport の扱いを変え、WebKit は対象外である）。
    ...[
      { name: "mobile-320", viewport: { width: 320, height: 640 } },
      { name: "mobile-390", viewport: { width: 390, height: 844 } },
    ].map(({ name, viewport }) => ({
      name,
      testMatch: mobileSpec,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], viewport, hasTouch: true, storageState: authFile },
    })),
  ],
  // build 済みの dist を配信する。既に E2E_WEB_PORT（既定は 5173）で何かが応答していれば、別の server を検証しないよう失敗する。
  webServer: {
    command: "vp preview --mode test",
    url: webOrigin,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
