import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StatusScreen } from "@/components/status-screen";

// 別のタブがテナントを切り替えた後に、古い画面の要求が 403 の不一致になると、ここへ移る（ADR-153）。
// API を呼ばない。/ を全読み込みで開き直すと、新しい文書が切り替えた後のテナントを読む。
const TenantChangedPage = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <StatusScreen
      heading={t("tenancy.changedHeading")}
      description={t("tenancy.changedDescription")}
      link={{ href: "/", label: t("tenancy.reopenTop") }}
    />
  );
};

export const Route = createFileRoute("/tenant-changed")({ component: TenantChangedPage });
