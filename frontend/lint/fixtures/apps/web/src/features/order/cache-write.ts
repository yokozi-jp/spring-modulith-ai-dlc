import { getListOrdersQueryKey } from "@frontend/api/endpoints/ordering/ordering";
import type { QueryClient } from "@tanstack/react-query";

export async function writeCache(queryClient: QueryClient, items: Set<string>) {
  const queryKey = getListOrdersQueryKey();
  queryClient.setQueryData(queryKey, []);
  queryClient.setQueriesData({ queryKey }, []);
  await queryClient.invalidateQueries({ queryKey });
  queryClient.removeQueries({ queryKey });
  await queryClient.resetQueries({ queryKey });
  await queryClient.refetchQueries({ queryKey });
  await queryClient.cancelQueries({ queryKey });
  queryClient.clear();
  items.clear();
  return queryClient.getQueryData(queryKey);
}
