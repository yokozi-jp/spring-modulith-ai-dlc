import { Button } from "@frontend/ui/button";
import { MoonIcon, SunIcon } from "lucide-react";
import type { ReactElement } from "react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { chooseTheme, getTheme, subscribeTheme } from "@/lib/theme";

export const ThemeToggle = ({ className }: { className?: string }): ReactElement => {
  const { t } = useTranslation();
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label={next === "dark" ? t("theme.toDark") : t("theme.toLight")}
      onClick={() => {
        chooseTheme(next);
      }}
    >
      {next === "dark" ? <MoonIcon /> : <SunIcon />}
    </Button>
  );
};
