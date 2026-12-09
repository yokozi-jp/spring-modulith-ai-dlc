import { takeReturnTo } from "@frontend/api/login-return-to";
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

const DOCS_URL = "https://github.com/yokozi-jp/spring-modulith-ai-dlc/blob/main/docs/index.md";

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
          className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          href={DOCS_URL}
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
  beforeLoad,
  component: HomePage,
});
