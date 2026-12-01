import { useCancelOrder, useConfirmOrder } from "@frontend/api/endpoints/ordering/ordering";
import { idempotencyKeyHeaders } from "@frontend/api/idempotency-key";
import { useTranslation } from "react-i18next";

import { failureNotice } from "@/lib/notice";
import type { Notice } from "@/lib/notice";

/**
 * 確定と取消。押した時点の表示中の lockNo を本文で送る（表示している版と送る版が同じなので、黙って差し込まない）。
 * 409 は通知だけにし、最新の表示は全 query の無効化に任せる。
 */
export const useOrderStatusActions = (
  orderId: string,
  lockNo: number,
  setNotice: (notice: Notice | undefined) => void,
): { isPending: boolean; handleConfirm: () => void; handleCancel: () => void } => {
  const { t } = useTranslation();
  // 毎回作り直される mutation の結果ではなく、安定した mutate を取り出して React Compiler の memo を効かせる。
  const { mutate: confirm, isPending: isConfirming } = useConfirmOrder();
  const { mutate: cancel, isPending: isCancelling } = useCancelOrder();
  const data = { lockNo };
  const isPending = isConfirming || isCancelling;

  const onError = (error: unknown): void => {
    setNotice(
      failureNotice(t, error, {
        conflict: t("orders.notice.actionConflict"),
        unprocessable: t("orders.notice.actionUnprocessable"),
      }),
    );
  };

  return {
    isPending,
    handleConfirm: () => {
      if (isPending) {
        return;
      }
      setNotice(undefined);
      confirm(
        { orderId, data, headers: idempotencyKeyHeaders() },
        {
          onSuccess: () => {
            setNotice({ heading: t("orders.notice.confirmed") });
          },
          onError,
        },
      );
    },
    // 取消は戻せないが、確認の dialog を挟まずに送る。明細の変更の form が dirty でも確定と取消を送り、
    // 成功すると DRAFT でなくなって form ごと入力が消える。確認の dialog を挟むのは #186 で扱う。
    handleCancel: () => {
      if (isPending) {
        return;
      }
      setNotice(undefined);
      cancel(
        { orderId, data, headers: idempotencyKeyHeaders() },
        {
          onSuccess: () => {
            setNotice({ heading: t("orders.notice.cancelled") });
          },
          onError,
        },
      );
    },
  };
};
