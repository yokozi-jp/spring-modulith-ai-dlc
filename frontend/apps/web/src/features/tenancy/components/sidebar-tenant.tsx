import { useFindCurrentTenant } from "@frontend/api/endpoints/tenancy/tenancy";
import { BuildingIcon } from "lucide-react";
import type { ReactElement } from "react";

// アプリシェルのサイドバーの欄は、読み込み中も失敗も何も出さず、画面の残りを使える状態に保つ（docs/frontend/routing-and-state.md）。
// 再取得が 403 になって data が消えたときも、欄が消えるだけでシェルは残る。
export const SidebarTenant = (): ReactElement | undefined => {
  const { data } = useFindCurrentTenant();

  if (data === undefined) {
    return undefined;
  }
  return (
    <div className="flex items-center gap-2 p-2 group-data-[state=collapsed]:p-0">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        <BuildingIcon className="size-4" />
      </div>
      <p className="min-w-0 flex-1 text-sm font-medium wrap-anywhere group-data-[state=collapsed]:sr-only">
        {data.data.tenantName}
      </p>
    </div>
  );
};
