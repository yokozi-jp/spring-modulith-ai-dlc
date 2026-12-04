import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { useMemo } from "react";
import type { ReactElement } from "react";

import { routerDefaults } from "@/router-defaults";
import { routeTree } from "@/routeTree.gen";
import { createTestQueryClient } from "@/testing/query-client";

// main.tsx とテストの renderRoute と同じ routeTree と routerDefaults で、path の画面を出す。
// 失敗の状態を再試行の待ちなしで見せるため、QueryClient はテストと同じく再試行を外したものにする。
export const RouteScreen = ({ path }: { path: string }): ReactElement => {
  const queryClient = useMemo(() => createTestQueryClient(), []);
  const router = useMemo(
    () =>
      createRouter({
        history: createMemoryHistory({ initialEntries: [path] }),
        routeTree,
        context: { queryClient },
        ...routerDefaults,
      }),
    [path, queryClient],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
};
