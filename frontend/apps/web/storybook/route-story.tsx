import type { StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import type { RegisteredRouter } from "@tanstack/react-router";
import type { RequestHandler } from "msw";

import { createQueryClient } from "@/api/query-client";
import { routerDefaults } from "@/router-defaults";
import { routeTree } from "@/routeTree.gen";

import { worker } from "./worker";

const isLoaded = (
  loaded: Record<string, unknown>,
): loaded is { queryClient: QueryClient; router: RegisteredRouter } =>
  loaded.queryClient instanceof QueryClient && "router" in loaded;

/** 本番と同じ route と provider で path の画面を出す。backend の API は handlers が応える。 */
export const routeStory = (path: string, handlers: RequestHandler[]): StoryObj => ({
  parameters: { layout: "fullscreen" },
  loaders: [
    async () => {
      worker.resetHandlers(...handlers);
      const queryClient = createQueryClient();
      const router = createRouter({
        history: createMemoryHistory({ initialEntries: [path] }),
        routeTree,
        context: { queryClient },
        ...routerDefaults,
      });
      await router.load();
      return { queryClient, router };
    },
  ],
  render: (_args, { loaded }) => {
    if (!isLoaded(loaded)) {
      throw new Error("loader の結果がない");
    }
    return (
      <QueryClientProvider client={loaded.queryClient}>
        <RouterProvider router={loaded.router} />
      </QueryClientProvider>
    );
  },
});
