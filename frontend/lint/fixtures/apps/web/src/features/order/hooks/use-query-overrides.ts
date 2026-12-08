import { getListTenantMembersQueryKey, useListTenantMembers } from "@frontend/api/endpoints/tenancy/tenancy";

export const useQueryOverrides = (): Record<string, unknown> => {
  const literal = useListTenantMembers({ query: { queryKey: ["orders"] } });
  const asConst = useListTenantMembers({ query: { queryKey: ["orders"] as const } });
  const custom = useListTenantMembers({ query: { queryFn: () => Promise.reject(new Error("x")) } });
  const generated = useListTenantMembers({ query: { queryKey: getListTenantMembersQueryKey() } });
  return { literal, asConst, custom, generated };
};
