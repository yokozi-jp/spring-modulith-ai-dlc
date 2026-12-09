import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@frontend/ui/sidebar";
import { Link } from "@tanstack/react-router";
import { UsersIcon } from "lucide-react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

export const SidebarMembersMenu = (): ReactElement => {
  const { t } = useTranslation();

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <nav aria-label={t("nav.main")}>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                tooltip={t("tenancy.manageMembers")}
                render={<Link to="/members" />}
              >
                <UsersIcon />
                <span>{t("tenancy.manageMembers")}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </nav>
      </SidebarGroupContent>
    </SidebarGroup>
  );
};
