import { useListTenantMembers } from "@frontend/api/endpoints/tenancy/tenancy";

export const useOrderQuery = (): ReturnType<typeof useListTenantMembers> => useListTenantMembers();
