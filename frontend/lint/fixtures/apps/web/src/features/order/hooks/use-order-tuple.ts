import { useListOrders } from "@frontend/api/endpoints/ordering/ordering";

export function useOrderTuple() {
  const orders = useListOrders();
  return [orders.data, orders.isPending] as const;
}
