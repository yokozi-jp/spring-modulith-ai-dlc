import { loginPath } from "@frontend/api/unauthorized-redirect";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StatusScreen } from "@/components/status-screen";

// 戻り先を消さない。もう一度ログインしたら、ログインの前に開いていた画面へ戻る。
const LoginFailedPage = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <StatusScreen
      heading={t("loginFailedHeading")}
      description={t("loginFailedDescription")}
      link={{ href: loginPath, label: t("loginAgain") }}
    />
  );
};

export const Route = createFileRoute("/login-failed")({ component: LoginFailedPage });
