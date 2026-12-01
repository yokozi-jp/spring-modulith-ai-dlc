import { clearReturnTo } from "@frontend/api/login-return-to";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StatusScreen } from "@/components/status-screen";

const LoggedOutPage = (): ReactElement => {
  const { t } = useTranslation();

  return <StatusScreen heading={t("loggedOutHeading")} />;
};

// 利用者をまたいで戻り先を残さない。
const beforeLoad = (): void => {
  clearReturnTo();
};

export const Route = createFileRoute("/logged-out")({ beforeLoad, component: LoggedOutPage });
