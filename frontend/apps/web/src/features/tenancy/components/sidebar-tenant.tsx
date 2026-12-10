import { useFindCurrentTenant } from "@frontend/api/endpoints/tenancy/tenancy";
import { SidebarIdentity } from "@frontend/ui/sidebar";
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
    <SidebarIdentity
      media={
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <BuildingIcon className="size-4" />
        </div>
      }
    >
      <p className="font-medium wrap-anywhere">{data.data.tenantName}</p>
    </SidebarIdentity>
  );
};
