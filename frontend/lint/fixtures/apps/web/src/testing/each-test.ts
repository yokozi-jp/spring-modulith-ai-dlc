import { afterEach } from "vite-plus/test";

import { server } from "./server";

// oxlint-disable vitest/require-top-level-describe -- setupFiles の hook は全テストに効かせるため、describe の外に置く。
afterEach(() => {
  server.resetHandlers();
});
