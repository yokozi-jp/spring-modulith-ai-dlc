import { Button } from "@frontend/ui/button";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

export const RetryButton = (): ReactElement => {
  const { t } = useTranslation();
  const { reset } = useQueryErrorResetBoundary();
  const router = useRouter();

  return (
    <Button
      type="button"
      onClick={() => {
        reset();
        // loader の失敗は match の error 状態になり、invalidate の Promise は reject しない。
        void router.invalidate();
      }}
    >
      {t("retry")}
    </Button>
  );
};
