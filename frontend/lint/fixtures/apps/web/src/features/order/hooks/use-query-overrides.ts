import { getListOrdersQueryKey, useListOrders } from "@frontend/api/endpoints/ordering/ordering";

export const useQueryOverrides = (): Record<string, unknown> => {
  const literal = useListOrders(undefined, { query: { queryKey: ["orders"] } });
  const asConst = useListOrders(undefined, { query: { queryKey: ["orders"] as const } });
  const custom = useListOrders(undefined, { query: { queryFn: () => Promise.reject(new Error("x")) } });
  const generated = useListOrders(undefined, { query: { queryKey: getListOrdersQueryKey() } });
  return { literal, asConst, custom, generated };
};
