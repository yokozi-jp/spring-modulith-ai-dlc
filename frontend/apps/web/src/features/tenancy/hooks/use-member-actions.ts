import {
  useChangeTenantMemberRole,
  useRemoveTenantMember,
} from "@frontend/api/endpoints/tenancy/tenancy";
import { idempotencyKeyHeaders } from "@frontend/api/idempotency-key";
import { isLeavingOnUnauthorized } from "@frontend/api/unauthorized-redirect";
import { useTranslation } from "react-i18next";

import { failureNotice } from "@/lib/notice";
import type { Notice } from "@/lib/notice";

/**
 * 役割の変更と所属の取り外し。押した時点の表示中の lockNo を送る（表示している版と送る版が同じなので、黙って差し込まない）。
 * 409 は通知だけにし、最新の一覧は全 query の無効化に任せる。自動で再送しない。
 */
export const useMemberActions = (
  lockNo: number,
  setNotice: (notice: Notice | undefined) => void,
): {
  isPending: boolean;
  handleChangeRole: (userId: string, role: string) => void;
  handleRemove: (userId: string) => void;
} => {
  const { t } = useTranslation();
  // 毎回作り直される mutation の結果ではなく、安定した mutate を取り出して React Compiler の memo を効かせる。
  const { mutate: changeRole, isPending: isChanging } = useChangeTenantMemberRole();
  const { mutate: removeMember, isPending: isRemoving } = useRemoveTenantMember();

  const callbacks = (
    success: string,
  ): { onSuccess: () => void; onError: (error: unknown) => void } => ({
    onSuccess: () => {
      setNotice({ heading: success });
    },
    onError: (error: unknown) => {
      // 401 の遷移は新しい文書が届くまでこの画面を描画し続ける。失敗の通知を出さずに遷移を待つ。
      if (isLeavingOnUnauthorized(error)) {
        return;
      }
      setNotice(
        failureNotice(t, error, {
          notFound: t("tenancy.members.notice.notFound"),
          conflict: t("tenancy.members.notice.conflict"),
          unprocessable: t("tenancy.members.notice.lastAdmin"),
        }),
      );
    },
  });

  return {
    isPending: isChanging || isRemoving,
    handleChangeRole: (userId: string, role: string) => {
      setNotice(undefined);
      changeRole(
        { userId, data: { role, lockNo }, headers: idempotencyKeyHeaders() },
        callbacks(t("tenancy.members.notice.roleChanged")),
      );
    },
    handleRemove: (userId: string) => {
      setNotice(undefined);
      removeMember(
        { userId, params: { lockNo }, headers: idempotencyKeyHeaders() },
        callbacks(t("tenancy.members.notice.removed")),
      );
    },
  };
};
