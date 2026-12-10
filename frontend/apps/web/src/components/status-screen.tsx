import { loginPath } from "@frontend/api/unauthorized-redirect";
import { buttonVariants } from "@frontend/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@frontend/ui/empty";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { StandaloneFrame } from "@/components/standalone-frame";

/** アプリシェルの外で、ヘッダーとフッターを付けて、状態の見出しと説明と、文書を読み直すリンク（既定はもう一度ログインするリンク）を出す画面。 */
export const StatusScreen = ({
  heading,
  description,
  link,
}: {
  heading: string;
  description?: string;
  link?: { href: string; label: string };
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <StandaloneFrame>
      <title>{t("title")}</title>
      <Empty>
        <EmptyHeader>
          <EmptyTitle level={1}>{heading}</EmptyTitle>
          {description === undefined ? undefined : (
            <EmptyDescription>{description}</EmptyDescription>
          )}
        </EmptyHeader>
        <EmptyContent>
          {/* ログインは backend の OAuth2 の入口で、ほかのリンクも前の文書の memory を捨てるので、router の Link ではなく全画面遷移にする。 */}
          <a href={link?.href ?? loginPath} className={buttonVariants({ variant: "outline" })}>
            {link?.label ?? t("loginAgain")}
          </a>
        </EmptyContent>
      </Empty>
    </StandaloneFrame>
  );
};
