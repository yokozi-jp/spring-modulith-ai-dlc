import { resetExpectedTenantForTesting } from "@frontend/api/expected-tenant";
import { QueryClientProvider } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import type { ComponentProps, ReactElement } from "react";

import { routerDefaults } from "@/router-defaults";
import { routeTree } from "@/routeTree.gen";
import { createTestQueryClient } from "@/testing/query-client";

interface Screen {
  path: string;
  queryClient: QueryClient;
  router: ComponentProps<typeof RouterProvider>["router"];
}

const createScreen = (path: string): Screen => {
  const queryClient = createTestQueryClient();
  // 新しい router は、新しい文書と同じく、まだテナントを見ていない状態から始める。loader は言語の切り替えでも再実行されるので、router を作るここで消す。
  resetExpectedTenantForTesting();
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree,
    context: { queryClient },
    ...routerDefaults,
  });
  return { path, queryClient, router };
};

// main.tsx とテストの renderRoute と同じ routeTree と routerDefaults で、path の画面を出す。
// 失敗の状態を再試行の待ちなしで見せるため、QueryClient はテストと同じく再試行を外したものにする。
// path が変わったときだけ、router と QueryClient を作り直す。
export const RouteScreen = ({ path }: { path: string }): ReactElement => {
  const [screen, setScreen] = useState(() => createScreen(path));
  if (screen.path !== path) {
    setScreen(createScreen(path));
  }

  return (
    <QueryClientProvider client={screen.queryClient}>
      <RouterProvider router={screen.router} />
    </QueryClientProvider>
  );
};
