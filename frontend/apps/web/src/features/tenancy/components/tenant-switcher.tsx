import type { MembershipResponse } from "@frontend/api/models";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@frontend/ui/dropdown-menu";
import { useSidebar } from "@frontend/ui/lib/sidebar-context";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@frontend/ui/sidebar";
import { ChevronsUpDownIcon } from "lucide-react";
import { useRef } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useTenantSelection } from "@/features/tenancy/hooks/use-tenant-selection";

/** サイドバーの上部で、今のテナント（children）を押すと、切り替え先のテナント（others）を並べるメニューを開く。 */
export const TenantSwitcher = ({
  others,
  currentName,
  children,
}: {
  others: MembershipResponse[];
  currentName: string;
  children: ReactNode;
}): ReactElement => {
  const { t } = useTranslation();
  const { isPending, handleSelect } = useTenantSelection();
  const { setIsOpenMobile } = useSidebar();
  // メニューを body の直下でなくサイドバーの中へ描画し、landmark の中に置く（axe の region）。
  const menuContainer = useRef<HTMLLIElement>(null);

  return (
    <SidebarMenu>
      <SidebarMenuItem ref={menuContainer}>
        <DropdownMenu>
          {/* 長い名前も省略せずに折り返すので、高さは中身に合わせる。 */}
          <DropdownMenuTrigger
            className="h-auto"
            disabled={isPending}
            render={(props) => <SidebarMenuButton size="lg" tooltip={currentName} {...props} />}
          >
            {children}
            <ChevronsUpDownIcon className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent container={menuContainer}>
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t("tenancy.switchTenant")}</DropdownMenuLabel>
              {others.map(({ tenantId, tenantName }) => (
                // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- jsx-a11y は DropdownMenuItem を div と読むが、Base UI の Menu.Item は role="menuitem" と Enter と Space の操作を持つ。
                <DropdownMenuItem
                  key={tenantId}
                  className="wrap-anywhere"
                  onClick={() => {
                    // 狭い画面のシートは modal で、開いた時点にあった失敗の通知の読み上げを aria-hidden にする。閉じてから送り、失敗を読み上げさせる。
                    setIsOpenMobile(false);
                    handleSelect(tenantId);
                  }}
                >
                  {tenantName}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
};
