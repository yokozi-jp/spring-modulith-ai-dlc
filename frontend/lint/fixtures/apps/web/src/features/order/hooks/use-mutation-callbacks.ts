import { useConfirmOrder } from "@frontend/api/endpoints/ordering/ordering";

export function useMutationCallbacks(onDone: () => void) {
  const confirm = useConfirmOrder({
    mutation: { retry: false, onSuccess: onDone, onError: onDone, onSettled: onDone },
  });
  function handleConfirm(orderId: string) {
    confirm.mutate({ orderId, data: { lockNo: 1 } }, { onSuccess: onDone, onError: onDone });
  }
  return { handleConfirm };
}
