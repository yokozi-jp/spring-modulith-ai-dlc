import { getListOrdersQueryKey } from "@frontend/api/endpoints/ordering/ordering";
import type { QueryClient } from "@tanstack/react-query";

export const writeCache = async (queryClient: QueryClient, items: Set<string>): Promise<unknown> => {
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
};
