import { buttonVariants } from "@frontend/ui/button";
import { Link, useMatch } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StandaloneFrame } from "@/components/standalone-frame";

export const RouteNotFound = (): ReactElement => {
  const { t } = useTranslation();
  const inShell = useMatch({ from: "/_authenticated", shouldThrow: false }) !== undefined;

  const notFound = (
    <section className="flex flex-col items-start gap-4 px-6 py-16 sm:px-10">
      <h1 className="text-2xl font-semibold">{t("notFoundHeading")}</h1>
      <p className="text-muted-foreground">{t("notFoundDescription")}</p>
      <Link to="/" className={buttonVariants({ variant: "outline" })}>
        {t("backToHome")}
      </Link>
    </section>
  );

  // アプリシェルの外（どの route にも一致しない URL）では、ヘッダー、main、フッターをほかが持たないので、枠ごと出す。
  return inShell ? notFound : <StandaloneFrame>{notFound}</StandaloneFrame>;
};
