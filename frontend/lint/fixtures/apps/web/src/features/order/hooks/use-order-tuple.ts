import { useListOrders } from "@frontend/api/endpoints/ordering/ordering";

export const useOrderTuple = (): readonly [unknown, boolean] => {
  const orders = useListOrders();
  return [orders.data, orders.isPending] as const;
};
