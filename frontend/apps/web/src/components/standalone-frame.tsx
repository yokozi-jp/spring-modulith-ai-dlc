import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { AppFooter } from "@/components/app-footer";
import { ThemeToggle } from "@/components/theme-toggle";

/** アプリシェルの外の画面に、アプリ名と明暗の切替のヘッダー、`<main>`、フッターを付ける。サイドバーとパンくずは、ログインとテナントが要るので持たない。 */
export const StandaloneFrame = ({ children }: { children: ReactNode }): ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="flex items-center gap-2 border-b px-4 py-2">
        <span className="text-sm font-medium">{t("title")}</span>
        <ThemeToggle className="ml-auto" />
      </header>
      <main className="flex flex-1">{children}</main>
      <AppFooter />
    </div>
  );
};
