import type { ParseKeys } from "i18next";

import { RouteError } from "@/components/route-error";
import { RouteNotFound } from "@/components/route-not-found";
import { RoutePending } from "@/components/route-pending";
import { reportCaughtError } from "@/lib/telemetry";

// 画面の名前を持つ route は、staticData の breadcrumb に名前の message key を書く（docs/frontend/routing-and-state.md）。
declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    breadcrumb?: ParseKeys;
  }
}

// main.tsx とルートのテストが同じ既定値でルーターを作るよう、ここにまとめる。
export const routerDefaults = {
  // loader の失敗も、描画中の例外も、error 表示へ切り替わる前にここで一度報告する。
  defaultOnCatch: (error: unknown) => {
    reportCaughtError(error);
  },
  defaultPendingComponent: RoutePending,
  defaultErrorComponent: RouteError,
  defaultNotFoundComponent: RouteNotFound,
  // リンクへのホバーやフォーカスで遷移先のコードとloaderを先読みする。
  defaultPreload: "intent",
  // 先読みしたデータの鮮度はTanStack Queryに任せ、ルーター側ではキャッシュしない。
  defaultPreloadStaleTime: 0,
  // path parameter が変わったら route の component を作り直し、前の値で初期化した state を残さない。
  defaultRemountDeps: ({ params }: { params: unknown }) => params,
  // ブラウザの戻る操作や進む操作で、遷移前のスクロール位置を復元する。
  scrollRestoration: true,
} as const;
