import {
  useChangeTenantMemberRole,
  useRemoveTenantMember,
} from "@frontend/api/endpoints/tenancy/tenancy";

declare const fallback: (variables: unknown) => void;
declare const useLocalThing: () => { mutate: (variables: string) => void };

export const useMutationNotice = (
  notices: { onSuccess: () => void; onError: () => void },
): { handleAll: (userId: string) => void } => {
  const { mutate: changeRole } = useChangeTenantMemberRole();
  const { mutate } = useRemoveTenantMember();
  const confirm = useChangeTenantMemberRole();
  const { mutateAsync } = useRemoveTenantMember();
  const { mutate: withDefault = fallback } = useRemoveTenantMember();
  const local = useLocalThing();
  const handleAll = (userId: string): void => {
    // 報告する：第 2 引数がない
    changeRole({ userId, data: { role: "ADMIN" } });
    mutate({ userId });
    confirm.mutate({ userId, data: { role: "MEMBER" } });
    withDefault({ userId });
    // 報告しない：第 2 引数がある
    changeRole({ userId, data: { role: "ADMIN" } }, notices);
    mutate({ userId }, notices);
    confirm.mutate({ userId, data: { role: "MEMBER" } }, notices);
    // 報告しない：mutateAsync と、生成の Hook ではない mutate
    void mutateAsync({ userId });
    void confirm.mutateAsync({ userId, data: { role: "MEMBER" } });
    local.mutate(userId);
  };
  return { handleAll };
};
