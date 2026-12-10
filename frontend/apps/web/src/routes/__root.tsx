import { Toaster } from "@frontend/ui/toast";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

// 操作の結果の通知は、画面を移っても残るよう、すべての画面の外に 1 つ置く（ADR-154）。
const RootLayout = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <>
      <Outlet />
      <Toaster label={t("notice.region")} closeLabel={t("notice.close")} />
    </>
  );
};

// loaderから preloadQuery（src/api/preload-query.ts）などで queryClient を使えるよう、ルーターのcontextで受け渡す。
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootLayout,
});
