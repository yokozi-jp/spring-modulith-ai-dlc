import { useListTenantMembers } from "@frontend/api/endpoints/tenancy/tenancy";

export const useOrderTuple = (): readonly [unknown, boolean] => {
  const orders = useListTenantMembers();
  return [orders.data, orders.isPending] as const;
};
