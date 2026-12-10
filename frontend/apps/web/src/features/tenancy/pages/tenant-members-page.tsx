import { useListTenantMembersSuspense } from "@frontend/api/endpoints/tenancy/tenancy";
import { listTenantMembersQueryLimitDefault } from "@frontend/api/zod/tenancy/tenancy.zod";
import { getRouteApi } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { MembersTable } from "@/features/tenancy/components/members-table";
import { useMemberActions } from "@/features/tenancy/hooks/use-member-actions";
import { listTenantMembersParams } from "@/features/tenancy/member-list";

const routeApi = getRouteApi("/_authenticated/_tenant/members");

export const TenantMembersPage = (): ReactElement => {
  const { t } = useTranslation();
  const { page } = routeApi.useLoaderDeps();
  const navigate = routeApi.useNavigate();
  const { data } = useListTenantMembersSuspense(listTenantMembersParams(page));
  const { isPending, handleChangeRole, handleRemove } = useMemberActions(data.data.lockNo);

  return (
    <section className="flex flex-col gap-6 px-6 py-10 sm:px-10" aria-labelledby="members-heading">
      <title>{t("tenancy.members.title")}</title>
      <div className="flex flex-col gap-2">
        <h1 id="members-heading" className="text-2xl font-semibold">
          {t("tenancy.members.title")}
        </h1>
        <p className="text-muted-foreground">{t("tenancy.members.description")}</p>
      </div>
      <MembersTable
        items={data.data.items}
        page={page}
        limit={listTenantMembersQueryLimitDefault}
        totalItems={data.data.totalItems}
        onPageChange={(next) => {
          void navigate({ search: { page: next } });
        }}
        isPending={isPending}
        onChangeRole={handleChangeRole}
        onRemove={handleRemove}
      />
    </section>
  );
};
