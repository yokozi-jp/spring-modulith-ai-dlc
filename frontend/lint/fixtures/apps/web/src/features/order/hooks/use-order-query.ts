import { useListOrders } from "@frontend/api/endpoints/ordering/ordering";

export function useOrderQuery() {
  return useListOrders();
}
