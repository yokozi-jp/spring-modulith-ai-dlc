import { useFindCurrentTenantSuspense } from "@frontend/api/endpoints/tenancy/tenancy";
import { BuildingIcon } from "lucide-react";
import type { ReactElement } from "react";

// 業務の画面の route（_tenant）が先読みしたテナントを読むので、この component は業務の画面の中でだけ描く。
export const SidebarTenant = (): ReactElement => {
  const { data } = useFindCurrentTenantSuspense();

  return (
    <div className="flex items-center gap-2 p-2">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        <BuildingIcon className="size-4" />
      </div>
      <p className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{data.data.tenantName}</p>
    </div>
  );
};
