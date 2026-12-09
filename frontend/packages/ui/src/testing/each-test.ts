import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vite-plus/test";

// Vitest の setupFiles。DOM を描画するテストの後片付けをまとめる（docs/frontend/testing.md）。
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
