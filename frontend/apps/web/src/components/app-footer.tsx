import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

export const AppFooter = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <footer className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
      {t("copyright")}
    </footer>
  );
};
