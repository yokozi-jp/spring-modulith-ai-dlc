import type { QueryClient } from "@tanstack/react-query";

export function resetCache(queryClient: QueryClient) {
  queryClient.removeQueries();
  queryClient.clear();
  return queryClient.invalidateQueries();
}
