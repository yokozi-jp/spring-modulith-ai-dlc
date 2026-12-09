import { takeReturnTo } from "@frontend/api/login-return-to";
import { buttonVariants } from "@frontend/ui/button";
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

const docsUrl = "https://github.com/yokozi-jp/spring-modulith-ai-dlc/blob/main/docs/index.md";

const HomePage = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="px-6 py-16 sm:px-10">
      <title>{t("title")}</title>
      <section
        className="mx-auto flex w-full max-w-4xl flex-col items-start gap-4"
        aria-labelledby="page-heading"
      >
        <h1 id="page-heading" className="text-4xl font-semibold tracking-tight sm:text-5xl">
          {t("heading")}
        </h1>
        <p className="text-lg/8 wrap-anywhere text-muted-foreground">{t("intro")}</p>
        <a
          className={buttonVariants({ variant: "link" })}
          href={docsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("docsLink")}
        </a>
      </section>
    </div>
  );
};

const beforeLoad = ({ preload }: { preload: boolean }): void => {
  // 先読みで戻り先を消さない。
  if (preload) {
    return;
  }
  const returnTo = takeReturnTo();
  if (returnTo !== undefined) {
    // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router は redirect を throw で受け取る。
    throw redirect({ href: returnTo });
  }
};

export const Route = createFileRoute("/_authenticated/_tenant/")({
  staticData: { breadcrumb: "nav.home" },
  beforeLoad,
  component: HomePage,
});
