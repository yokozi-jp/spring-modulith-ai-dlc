import { useConfirmOrder } from "@frontend/api/endpoints/ordering/ordering";

export const useMutationCallbacks = (
  onDone: () => void,
): { handleConfirm: (orderId: string) => void } => {
  const confirm = useConfirmOrder({
    mutation: { retry: false, onSuccess: onDone, onError: onDone, onSettled: onDone },
  });
  const handleConfirm = (orderId: string): void => {
    confirm.mutate({ orderId, data: { lockNo: 1 } }, { onSuccess: onDone, onError: onDone });
  };
  return { handleConfirm };
};
