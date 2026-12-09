import { useFindCurrentUser } from "@frontend/api/endpoints/tenancy/tenancy";
import type { ReactElement } from "react";

import { SidebarUser } from "@/components/sidebar-user";

// サイドバーは画面の主な内容ではないので、読めないあいだは何も出さず、画面の残りを使える状態に保つ（docs/frontend/routing-and-state.md）。
export const SidebarCurrentUser = (): ReactElement | undefined => {
  const { data } = useFindCurrentUser();

  if (data === undefined) {
    return undefined;
  }
  return <SidebarUser name={data.data.name} email={data.data.email} />;
};
