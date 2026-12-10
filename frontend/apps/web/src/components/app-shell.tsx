import { Separator } from "@frontend/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@frontend/ui/sidebar";
import { Outlet } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { AppBreadcrumb } from "@/components/app-breadcrumb";
import { ThemeToggle } from "@/components/theme-toggle";

// テナントやログインした利用者など、業務の層に属するサイドバーの中身は、route が組んで渡す（docs/frontend/architecture.md）。
export const AppShell = ({
  sidebarHeader,
  sidebarContent,
  sidebarFooter,
}: {
  sidebarHeader: ReactNode;
  sidebarContent: ReactNode;
  sidebarFooter: ReactNode;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <SidebarProvider>
      <Sidebar label={t("nav.title")} mobileDescription={t("nav.description")}>
        <SidebarHeader>{sidebarHeader}</SidebarHeader>
        <SidebarContent>{sidebarContent}</SidebarContent>
        <SidebarFooter>{sidebarFooter}</SidebarFooter>
        <SidebarRail aria-label={t("nav.rail")} />
      </Sidebar>
      <SidebarInset>
        <header className="flex items-center gap-2 border-b px-4 py-2">
          <SidebarTrigger aria-label={t("nav.toggle")} />
          <Separator orientation="vertical" className="data-vertical:h-4 data-vertical:self-auto" />
          <AppBreadcrumb />
          <ThemeToggle className="ml-auto" />
        </header>
        <main className="flex-1">
          <Outlet />
        </main>
        <footer className="border-t px-4 py-3 text-center text-xs text-muted-foreground">
          {t("copyright")}
        </footer>
      </SidebarInset>
    </SidebarProvider>
  );
};
