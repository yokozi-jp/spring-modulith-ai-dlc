import { ApiProblemError, isTenantMismatch, isTenantNotSelected } from "@frontend/api/api-error";
import { isLeavingOnUnauthorized } from "@frontend/api/unauthorized-redirect";
import { buttonVariants } from "@frontend/ui/button";
import { Link } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { RetryButton } from "./retry-button";
import { RoutePending } from "./route-pending";
import { TenantChangedNotice } from "./tenant-changed-notice";

// error.message は内部情報を含みうるため表示せず、カタログの文言だけを出す。
export const RouteError = ({ error }: ErrorComponentProps): ReactElement => {
  const { t } = useTranslation();

  // ログインへの遷移は新しい文書が届くまでこの画面を描画し続ける。異常ではないので、エラーを出さず待つ。
  if (isLeavingOnUnauthorized(error)) {
    return <RoutePending />;
  }

  // 所属を外されたときなどは、再試行しても同じ 403 になるため、テナントを選び直す画面へ案内する。
  if (isTenantNotSelected(error)) {
    return (
      <section className="flex flex-col items-start gap-4 px-6 py-16 sm:px-10" role="alert">
        <h1 className="text-2xl font-semibold">{error.problem?.title ?? t("errorHeading")}</h1>
        <p className="text-muted-foreground">{t("tenancy.notSelectedDescription")}</p>
        <Link to="/tenants" className={buttonVariants()}>
          {t("tenancy.chooseTenant")}
        </Link>
      </section>
    );
  }

  // 別のタブがテナントを切り替えた後の 403。cache の onError が /tenant-changed へ移すので、移るまでのあいだに出る（ADR-153）。
  if (isTenantMismatch(error)) {
    return <TenantChangedNotice placement="shell" />;
  }

  // テナントを選ぶ前の 403 と、テナントの不一致の 403 は上の分岐で扱うので、ここに残る 403 は権限不足で、再試行しても変わらない。
  // 役割の構成が変わりうるため、必要な役割は書かない。
  if (error instanceof ApiProblemError && error.status === 403) {
    return (
      <section className="flex flex-col items-start gap-4 px-6 py-16 sm:px-10" role="alert">
        <h1 className="text-2xl font-semibold">{t("forbiddenHeading")}</h1>
        <p className="text-muted-foreground">{t("forbiddenDescription")}</p>
        <Link to="/" className={buttonVariants({ variant: "outline" })}>
          {t("backToHome")}
        </Link>
      </section>
    );
  }

  return (
    <section className="flex flex-col items-start gap-4 px-6 py-16 sm:px-10" role="alert">
      <h1 className="text-2xl font-semibold">{t("errorHeading")}</h1>
      <p className="text-muted-foreground">{t("errorDescription")}</p>
      <RetryButton />
    </section>
  );
};
