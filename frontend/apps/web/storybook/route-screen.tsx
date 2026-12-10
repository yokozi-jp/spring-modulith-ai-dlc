import { resetExpectedTenantForTesting } from "@frontend/api/expected-tenant";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
// oxlint-disable-next-line react-rules/no-memoization -- router の同一性が契約で、作り直すと router の状態を失い、テナントの記憶も消える。Compiler の memo は保証ではない。
import { useMemo } from "react";
import type { ReactElement } from "react";

import { routerDefaults } from "@/router-defaults";
import { routeTree } from "@/routeTree.gen";
import { createTestQueryClient } from "@/testing/query-client";

// main.tsx とテストの renderRoute と同じ routeTree と routerDefaults で、path の画面を出す。
// 失敗の状態を再試行の待ちなしで見せるため、QueryClient はテストと同じく再試行を外したものにする。
export const RouteScreen = ({ path }: { path: string }): ReactElement => {
  const queryClient = useMemo(() => createTestQueryClient(), []);
  const router = useMemo(() => {
    // 新しい router は、新しい文書と同じく、まだテナントを見ていない状態から始める。loader は言語の切り替えでも再実行されるので、router を作るここで消す。
    resetExpectedTenantForTesting();
    return createRouter({
      history: createMemoryHistory({ initialEntries: [path] }),
      routeTree,
      context: { queryClient },
      ...routerDefaults,
    });
  }, [path, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
};
