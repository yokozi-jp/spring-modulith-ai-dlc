import type { QueryClient } from "@tanstack/react-query";

import { createQueryClient } from "@/api/query-client";

/**
 * 本番と同じ設定の QueryClient から、query の再試行を外し、mutation の再試行の待ちを 0 にする。失敗の表示を待たずに確かめるため。
 * mutation を再試行するかの判定は本番のまま残す。
 * pageshow は文書の window でなく page から受けるので、listener がテストをまたいで残らない。page を渡さなければ、どこからも受けない。
 */
export const createTestQueryClient = (page: EventTarget = new EventTarget()): QueryClient => {
  const queryClient = createQueryClient(page);
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({
    queries: { ...defaults.queries, retry: false },
    mutations: { ...defaults.mutations, retryDelay: 0 },
  });
  return queryClient;
};
