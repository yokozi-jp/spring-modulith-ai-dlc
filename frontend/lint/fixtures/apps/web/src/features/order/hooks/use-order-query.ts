import { useListOrders } from "@frontend/api/endpoints/ordering/ordering";

export const useOrderQuery = (): ReturnType<typeof useListOrders> => useListOrders();
