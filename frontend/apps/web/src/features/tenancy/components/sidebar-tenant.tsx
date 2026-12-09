import { useFindCurrentTenant } from "@frontend/api/endpoints/tenancy/tenancy";
import { BuildingIcon } from "lucide-react";
import type { ReactElement } from "react";

// サイドバーは画面の主な内容ではないので、読めないあいだは何も出さず、画面の残りを使える状態に保つ（docs/frontend/routing-and-state.md）。
export const SidebarTenant = (): ReactElement | undefined => {
  const { data } = useFindCurrentTenant();

  if (data === undefined) {
    return undefined;
  }
  return (
    <div className="flex items-center gap-2 p-2">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        <BuildingIcon className="size-4" />
      </div>
      <p className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{data.data.tenantName}</p>
    </div>
  );
};
