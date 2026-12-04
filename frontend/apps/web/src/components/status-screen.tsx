import { loginPath } from "@frontend/api/unauthorized-redirect";
import { buttonVariants } from "@frontend/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@frontend/ui/empty";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

/** アプリシェルの外で、状態の見出しと説明と、もう一度ログインするリンクを出す画面。 */
export const StatusScreen = ({
  heading,
  description,
}: {
  heading: string;
  description?: string;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-svh bg-background text-foreground">
      <title>{t("title")}</title>
      <main className="flex flex-1">
        <Empty>
          <EmptyHeader>
            <EmptyTitle level={1}>{heading}</EmptyTitle>
            {description === undefined ? undefined : (
              <EmptyDescription>{description}</EmptyDescription>
            )}
          </EmptyHeader>
          <EmptyContent>
            {/* ログインは backend の OAuth2 の入口なので、router の Link ではなく全画面遷移にする。 */}
            <a href={loginPath} className={buttonVariants({ variant: "outline" })}>
              {t("loginAgain")}
            </a>
          </EmptyContent>
        </Empty>
      </main>
    </div>
  );
};
