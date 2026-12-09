import { resetExpectedTenantForTesting } from "@frontend/api/expected-tenant";
import { afterAll, afterEach, beforeAll, vi } from "vite-plus/test";

import { server } from "./msw";

// Vitest の setupFiles。MSW の server と後片付けを、この package の全テストでまとめる。
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});

afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  resetExpectedTenantForTesting();
});

afterAll(() => {
  server.close();
});
