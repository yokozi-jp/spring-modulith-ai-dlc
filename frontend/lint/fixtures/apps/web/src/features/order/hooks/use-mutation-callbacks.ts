import { useChangeTenantMemberRole } from "@frontend/api/endpoints/tenancy/tenancy";

export const useMutationCallbacks = (
  onDone: () => void,
): { handleConfirm: (orderId: string) => void } => {
  const confirm = useChangeTenantMemberRole({
    mutation: { retry: false, onSuccess: onDone, onError: onDone, onSettled: onDone },
  });
  const handleConfirm = (orderId: string): void => {
    confirm.mutate({ userId: orderId, data: { role: "ADMIN" } }, { onSuccess: onDone, onError: onDone });
  };
  return { handleConfirm };
};
