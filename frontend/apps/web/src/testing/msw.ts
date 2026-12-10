import { setupServer } from "msw/node";

import { defaultHandlers } from "./default-handlers";

/**
 * 全テストが共有する MSW の server。起動と後片付けは each-test.ts が行い、handler はテストごとに server.use() で足す。
 */
export const server = setupServer(...defaultHandlers);
