import type { StoryObj } from "@storybook/react-vite";
import type { RequestHandler } from "msw";

import type { RouteScreen } from "./route-screen";
import { worker } from "./worker";

/** path の画面を本番と同じ route で出す。backend の API は、既定のテナントに handlers を足して応える。 */
export const routeStory = (
  path: string,
  handlers: RequestHandler[],
): StoryObj<typeof RouteScreen> => ({
  args: { path },
  loaders: [
    () => {
      worker.resetHandlers();
      worker.use(...handlers);
    },
  ],
});
