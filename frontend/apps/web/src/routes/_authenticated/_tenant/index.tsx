import { takeReturnTo } from "@frontend/api/login-return-to";
import { Badge } from "@frontend/ui/badge";
import { Button } from "@frontend/ui/button";
import { Card, CardContent } from "@frontend/ui/card";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

const linkCards = [
  {
    heading: "documentationHeading",
    lead: "documentationLead",
    links: [
      { href: "https://vite.dev/", label: "exploreVite" },
      { href: "https://www.typescriptlang.org", label: "learnTypeScript" },
    ],
  },
  {
    heading: "communityHeading",
    lead: "communityLead",
    links: [
      { href: "https://github.com/vitejs/vite", label: "github" },
      { href: "https://chat.vite.dev/", label: "discord" },
    ],
  },
] as const;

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
            <p className="text-lg/8 wrap-anywhere text-muted-foreground">{t("intro")}</p>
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
          {linkCards.map((card) => (
            <Card key={card.heading}>
              <CardContent>
                <h2 className="text-xl font-semibold">{t(card.heading)}</h2>
                <p className="mt-2 text-sm/6 text-muted-foreground">{t(card.lead)}</p>
                <ul className="mt-6 flex flex-col gap-3">
                  {card.links.map((link) => (
                    <li key={link.href}>
                      <a
                        className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t(link.label)}
                      </a>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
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
