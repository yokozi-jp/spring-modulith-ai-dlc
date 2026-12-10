import { useSelectTenant } from "@frontend/api/endpoints/tenancy/tenancy";
import { isLeavingOnUnauthorized } from "@frontend/api/unauthorized-redirect";
import { useTranslation } from "react-i18next";

import { failureNotice, notifyFailure } from "@/lib/notice";

/**
 * テナントを選ぶ。最初の選択と、選んだ後の選び直しで同じ扱いにする。
 * 成功すると文書を / で読み直すので、成功は通知しない（ADR-154）。
 * 401 の遷移の間は、新しい文書が届くまでこの画面が残るので、失敗を通知せずに遷移を待つ。
 */
export const useTenantSelection = (): {
  isPending: boolean;
  handleSelect: (tenantId: string) => void;
} => {
  const { t } = useTranslation();
  // テナントの選択は Idempotency-Key を送らない操作なので、自動で再試行しない（ADR-126）。
  // switchesTenant を付けると、成功の後に cache が文書を / で読み直す。前のテナントの画面の状態と focus を持ち越さず、この component が外れても読み直す（@frontend/api/tenant-change-redirect）。
  const { mutate, isPending } = useSelectTenant({
    mutation: { retry: false, meta: { switchesTenant: true } },
  });

  return {
    isPending,
    handleSelect: (tenantId: string) => {
      mutate(
        { data: { tenantId } },
        {
          // 選択は 409 と 404 を返さない。422 は所属のないテナントを選んだときに返る（OpenAPI の selectTenant）。
          onError: (error: unknown) => {
            // 401 の遷移は新しい文書が届くまでこの画面を描画し続ける。失敗の通知を出さずに遷移を待つ。
            if (isLeavingOnUnauthorized(error)) {
              return;
            }
            notifyFailure(
              failureNotice(t, error, {
                conflict: undefined,
                unprocessable: t("tenancy.chooseAnother"),
              }),
            );
          },
        },
      );
    },
  };
};
