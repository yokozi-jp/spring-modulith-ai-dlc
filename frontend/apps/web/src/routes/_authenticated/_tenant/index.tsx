import { takeReturnTo } from "@frontend/api/login-return-to";
import { Badge } from "@frontend/ui/badge";
import { Button } from "@frontend/ui/button";
import { Card, CardContent } from "@frontend/ui/card";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

const HomePage = (): ReactElement => {
  const [count, setCount] = useState(0);
  const { t } = useTranslation();

  return (
    <div className="px-6 py-16 sm:px-10">
      <title>{t("title")}</title>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-12">
        <section className="flex flex-col items-start gap-6" aria-labelledby="page-heading">
          <Badge variant="secondary">{t("stack")}</Badge>
          <div className="flex max-w-2xl flex-col gap-3">
            <h1 id="page-heading" className="text-4xl font-semibold tracking-tight sm:text-5xl">
              {t("heading")}
            </h1>
            <p className="text-lg/8 text-muted-foreground">{t("intro")}</p>
          </div>
          <Button
            type="button"
            size="lg"
            onClick={() => {
              setCount((value) => value + 1);
            }}
          >
            {t("count", { count })}
          </Button>
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardContent>
              <h2 className="text-xl font-semibold">{t("documentationHeading")}</h2>
              <p className="mt-2 text-sm/6 text-muted-foreground">{t("documentationLead")}</p>
              <ul className="mt-6 flex flex-col gap-3">
                <li>
                  <a
                    className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    href="https://vite.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("exploreVite")}
                  </a>
                </li>
                <li>
                  <a
                    className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    href="https://www.typescriptlang.org"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("learnTypeScript")}
                  </a>
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <h2 className="text-xl font-semibold">{t("communityHeading")}</h2>
              <p className="mt-2 text-sm/6 text-muted-foreground">{t("communityLead")}</p>
              <ul className="mt-6 flex flex-col gap-3">
                <li>
                  <a
                    className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    href="https://github.com/vitejs/vite"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("github")}
                  </a>
                </li>
                <li>
                  <a
                    className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    href="https://chat.vite.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("discord")}
                  </a>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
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
