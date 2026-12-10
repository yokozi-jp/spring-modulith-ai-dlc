// Node 24 は Temporal をフラグなしで持たないため、テストでは常に polyfill を入れる（native があれば native を使う）。
// oxlint-disable-next-line import/no-unassigned-import -- グローバルの Temporal を入れる副作用だけの import である。
import "temporal-polyfill/global";
// oxlint-disable-next-line import/no-unassigned-import -- toHaveFocus などの matcher を expect へ登録する副作用だけの import である。
import "@testing-library/jest-dom/vitest";
import { resetExpectedTenantForTesting } from "@frontend/api/expected-tenant";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, inject, vi } from "vite-plus/test";

import { replaceTelemetryForTesting } from "@/lib/telemetry";

import { server } from "./msw";

// jsdom は matchMedia を持たない。サイドバーが画面幅を読むため、常に広い画面として答える。
const noop = (): void => {
  // 画面幅は変わらないので、何もしない。
};
const wideScreen = (media: string): MediaQueryList =>
  Object.assign(new EventTarget(), {
    matches: false,
    media,
    // oxlint-disable-next-line unicorn/no-null -- MediaQueryList.onchange の型が null を要る。
    onchange: null,
    addListener: noop,
    removeListener: noop,
  });
if (typeof document !== "undefined" && typeof globalThis.matchMedia !== "function") {
  globalThis.matchMedia = wideScreen;
}

// Vitest の setupFiles。Node と jsdom の全テストで、Testing Library の待つ上限、MSW の server、後片付けをまとめる（docs/frontend/testing.md）。
configure({ asyncUtilTimeout: inject("asyncWaitTimeoutMs") });

// @/i18n は import の時点で document を使うため（languageChanged の listener）、jsdom のテストでだけ読み込む。
const resetJsdom = async (): Promise<void> => {
  if (typeof document !== "undefined") {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
    const { i18n } = await import("@/i18n");
    await i18n.changeLanguage("ja");
  }
};

beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(async () => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  replaceTelemetryForTesting();
  resetExpectedTenantForTesting();
  await resetJsdom();
});

afterAll(() => {
  server.close();
});
