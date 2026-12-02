import { afterEach } from "vite-plus/test";

import { server } from "./server";

afterEach(() => {
  server.resetHandlers();
});
