import { createFileRoute, useMatch } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { AppShell } from "@/components/app-shell";
import { SidebarCurrentUser } from "@/features/tenancy/components/sidebar-current-user";
import { SidebarMembersMenu } from "@/features/tenancy/components/sidebar-members-menu";
import { SidebarTenant } from "@/features/tenancy/components/sidebar-tenant";

const AuthenticatedLayout = (): ReactElement => {
  // テナントを選ぶ画面（/tenants）にはテナントが無いので、テナントの中でだけ意味を持つ項目を出さない。
  // 確認が済んでいない（pending）か失敗したテナントの match では、メニューも出さない。失敗は _tenant の境界が画面に出す。
  const isInTenant =
    useMatch({
      from: "/_authenticated/_tenant",
      shouldThrow: false,
      select: (match) => match.status === "success",
    }) ?? false;

  return (
    <AppShell
      sidebarHeader={isInTenant ? <SidebarTenant /> : undefined}
      sidebarContent={isInTenant ? <SidebarMembersMenu /> : undefined}
      sidebarFooter={<SidebarCurrentUser />}
    />
  );
};

// テナントを選ぶ画面もログインが要るため、テナントの確認は配下の _tenant の beforeLoad に置く。
// パンくずの先頭は、ログインが要る画面すべての上位にあるアプリ名で、ホーム（/）では現在の画面になる。
export const Route = createFileRoute("/_authenticated")({
  staticData: { breadcrumb: "title" },
  component: AuthenticatedLayout,
});
