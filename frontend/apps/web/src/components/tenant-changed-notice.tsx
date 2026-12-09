import { buttonVariants } from "@frontend/ui/button";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StatusScreen } from "./status-screen";

/**
 * 別のタブでテナントが切り替わったことを伝え、トップページを全読み込みで開き直すリンクを出す（ADR-153）。
 * API を呼ばない。/ を全読み込みで開き直すと、新しい文書が切り替えた後のテナントを読む。
 * screen は /tenant-changed の画面で、アプリシェルの外に出す。
 * shell は RouteError が、古い画面の要求が不一致の 403 になってから /tenant-changed へ移るまでのあいだ、アプリシェルの中に出す。
 */
export const TenantChangedNotice = ({
  placement,
}: {
  placement: "screen" | "shell";
}): ReactElement => {
  const { t } = useTranslation();
  const heading = t("tenancy.changedHeading");
  const description = t("tenancy.changedDescription");
  const reopenTop = t("tenancy.reopenTop");

  if (placement === "screen") {
    return (
      <StatusScreen
        heading={heading}
        description={description}
        link={{ href: "/", label: reopenTop }}
      />
    );
  }
  // 再試行しても同じ 403 になるため、文書を読み直すリンクだけを出す。
  return (
    <section className="flex flex-col items-start gap-4 px-6 py-16 sm:px-10" role="alert">
      <h1 className="text-2xl font-semibold">{heading}</h1>
      <p className="text-muted-foreground">{description}</p>
      <a href="/" className={buttonVariants()}>
        {reopenTop}
      </a>
    </section>
  );
};
