import { createFileRoute, useMatch } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { AppShell } from "@/components/app-shell";
import { SidebarTenant } from "@/features/tenancy/components/sidebar-tenant";

const AuthenticatedLayout = (): ReactElement => {
  // テナントを選ぶ画面（/tenants）にはテナントが無い。
  const isInTenant =
    useMatch({ from: "/_authenticated/_tenant", shouldThrow: false }) !== undefined;

  return <AppShell sidebarHeader={isInTenant ? <SidebarTenant /> : undefined} />;
};

// テナントを選ぶ画面もログインが要るため、テナントの確認は配下の _tenant の beforeLoad に置く。
export const Route = createFileRoute("/_authenticated")({ component: AuthenticatedLayout });
