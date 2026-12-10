import { loginPath } from "@frontend/api/unauthorized-redirect";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StatusScreen } from "@/components/status-screen";

// 戻り先を消さない。もう一度ログインしたら、有効期限が切れる前に開いていた画面へ戻る。
const SessionExpiredPage = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <StatusScreen
      heading={t("sessionExpiredHeading")}
      description={t("sessionExpiredDescription")}
      link={{ href: loginPath, label: t("loginAgain") }}
    />
  );
};

export const Route = createFileRoute("/session-expired")({ component: SessionExpiredPage });
