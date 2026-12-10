import { ApiProblemError } from "@frontend/api/api-error";
import { useSelectTenant } from "@frontend/api/endpoints/tenancy/tenancy";
import { isLeavingOnUnauthorized } from "@frontend/api/unauthorized-redirect";
import { useTranslation } from "react-i18next";

/**
 * テナントを選ぶ。最初の選択と、選んだ後の選び直しで同じ扱いにする。
 * 失敗したら backend の title を、title がなければカタログの文言を failure に入れる。
 * 401 の遷移の間は、新しい文書が届くまでこの画面が残るので、failure を入れずに遷移を待つ。
 */
export const useTenantSelection = (): {
  isPending: boolean;
  failure: string | undefined;
  handleSelect: (tenantId: string) => void;
} => {
  const { t } = useTranslation();
  // テナントの選択は Idempotency-Key を送らない操作なので、自動で再試行しない（ADR-126）。
  // switchesTenant を付けると、成功の後に cache が文書を / で読み直す。前のテナントの画面の状態と focus を持ち越さず、この component が外れても読み直す（@frontend/api/tenant-change-redirect）。
  const { mutate, isPending, isError, error } = useSelectTenant({
    mutation: { retry: false, meta: { switchesTenant: true } },
  });
  const failed = isError && !isLeavingOnUnauthorized(error);
  const problemTitle = error instanceof ApiProblemError ? error.problem?.title : undefined;

  return {
    isPending,
    failure: failed ? (problemTitle ?? t("tenancy.selectFailed")) : undefined,
    handleSelect: (tenantId: string) => {
      mutate({ data: { tenantId } });
    },
  };
};
