import type { StoryObj } from "@storybook/react-vite";
import type { RequestHandler } from "msw";

import type { RouteScreen } from "./route-screen";

/** path の画面を本番と同じ route で出す。backend の API は、既定のテナントに handlers を足して応える。 */
export const routeStory = (
  path: string,
  handlers: RequestHandler[],
): StoryObj<typeof RouteScreen> & { args: { path: string } } => ({
  args: { path },
  loaders: [
    async () => {
      // Service Worker はブラウザでしか作れない。story の一覧を読むだけのときは評価しないよう、描くときに読む。
      const { worker } = await import("./worker");
      worker.resetHandlers();
      worker.use(...handlers);
    },
  ],
});
