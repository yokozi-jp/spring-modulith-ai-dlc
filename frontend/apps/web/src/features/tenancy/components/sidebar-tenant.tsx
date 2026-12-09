import { useFindCurrentTenant, useListMemberships } from "@frontend/api/endpoints/tenancy/tenancy";
import { BuildingIcon } from "lucide-react";
import type { ReactElement } from "react";

import { TenantSwitcher } from "@/features/tenancy/components/tenant-switcher";

// アプリシェルのサイドバーの欄は、読み込み中も失敗も何も出さず、画面の残りを使える状態に保つ（docs/frontend/routing-and-state.md）。
// 再取得が 403 になって data が消えたときも、欄が消えるだけでシェルは残る。
// 切り替え先のテナントがあるときだけ、押すと切り替えるメニューにする。所属の一覧を読めないあいだと、切り替え先がないときは、名前だけを出す。
export const SidebarTenant = (): ReactElement | undefined => {
  const { data } = useFindCurrentTenant();
  const { data: memberships } = useListMemberships();

  if (data === undefined) {
    return undefined;
  }
  const { tenantId, tenantName } = data.data;
  const others = (memberships?.data.items ?? []).filter((item) => item.tenantId !== tenantId);
  const current = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
        <BuildingIcon className="size-4" />
      </span>
      <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">{tenantName}</span>
    </>
  );

  if (others.length === 0) {
    return <div className="flex items-center gap-2 p-2">{current}</div>;
  }
  return <TenantSwitcher others={others}>{current}</TenantSwitcher>;
};
