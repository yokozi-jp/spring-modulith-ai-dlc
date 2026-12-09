import { ApiProblemError } from "@frontend/api/api-error";
import { useSelectTenant } from "@frontend/api/endpoints/tenancy/tenancy";
import { useTranslation } from "react-i18next";

/**
 * テナントを選び、成功したら文書を / で読み直す。最初の選択と、選んだ後の選び直しで同じ扱いにする。
 * 失敗したら backend の title を、title がなければカタログの文言を failure に入れる。
 */
export const useTenantSelection = (): {
  isPending: boolean;
  failure: string | undefined;
  handleSelect: (tenantId: string) => void;
} => {
  const { t } = useTranslation();
  // テナントの選択は Idempotency-Key を送らない操作なので、自動で再試行しない（ADR-126）。
  // 選んでいる間と成功の後は、前のテナントの ID を添えた要求の不一致で /tenant-changed へ移らず、成功の後に query を取り直さない（src/api/query-client.ts）。
  const { mutate, isPending, isError, error } = useSelectTenant({
    mutation: { retry: false, meta: { switchesTenant: true } },
  });
  const problemTitle = error instanceof ApiProblemError ? error.problem?.title : undefined;

  return {
    isPending,
    failure: isError ? (problemTitle ?? t("tenancy.selectFailed")) : undefined,
    handleSelect: (tenantId: string) => {
      mutate(
        { data: { tenantId } },
        {
          // 前のテナントで読んだ画面の状態を持ち越さず、focus も文書の先頭に戻すため、文書を読み直す。
          onSuccess: () => {
            globalThis.location.assign("/");
          },
        },
      );
    },
  };
};
