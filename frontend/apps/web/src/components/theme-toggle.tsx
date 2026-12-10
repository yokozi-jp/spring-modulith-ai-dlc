import { Button } from "@frontend/ui/button";
import { MoonIcon, SunIcon } from "lucide-react";
import type { ReactElement } from "react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { chooseTheme, getTheme, subscribeTheme } from "@/lib/theme";

// 今の明暗の逆を選ぶ。ボタンの名前とアイコンは、押すと切り替わる先を表す。
export const ThemeToggle = (): ReactElement => {
  const { t } = useTranslation();
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="ml-auto"
      aria-label={next === "dark" ? t("theme.toDark") : t("theme.toLight")}
      onClick={() => {
        chooseTheme(next);
      }}
    >
      {next === "dark" ? <MoonIcon /> : <SunIcon />}
    </Button>
  );
};
