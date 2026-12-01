import type { QueryClient } from "@tanstack/react-query";

export const resetCache = async (queryClient: QueryClient): Promise<void> => {
  queryClient.removeQueries();
  queryClient.clear();
  await queryClient.invalidateQueries();
};
