import { useListTenantMembersSuspense } from "@frontend/api/endpoints/tenancy/tenancy";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { MembersTable } from "@/features/tenancy/components/members-table";
import { useMemberActions } from "@/features/tenancy/hooks/use-member-actions";

export const TenantMembersPage = (): ReactElement => {
  const { t } = useTranslation();
  const { data } = useListTenantMembersSuspense();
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
        isPending={isPending}
        onChangeRole={handleChangeRole}
        onRemove={handleRemove}
      />
    </section>
  );
};
