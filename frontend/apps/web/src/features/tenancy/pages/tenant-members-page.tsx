import { getListTenantMembersSuspenseQueryOptions } from "@frontend/api/endpoints/tenancy/tenancy";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useSuspenseQuery } from "@/api/use-suspense-query";
import { ProblemNotice } from "@/components/problem-notice";
import { MembersTable } from "@/features/tenancy/components/members-table";
import { useMemberActions } from "@/features/tenancy/hooks/use-member-actions";
import type { Notice } from "@/lib/notice";

export const TenantMembersPage = (): ReactElement => {
  const { t } = useTranslation();
  const { data } = useSuspenseQuery(getListTenantMembersSuspenseQueryOptions());
  const [notice, setNotice] = useState<Notice | undefined>();
  const { isPending, handleChangeRole, handleRemove } = useMemberActions(
    data.data.lockNo,
    setNotice,
  );

  return (
    <section className="flex flex-col gap-6 px-6 py-10 sm:px-10" aria-labelledby="members-heading">
      <title>{t("tenancy.members.title")}</title>
      <div className="space-y-2">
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
      <ProblemNotice notice={notice} />
    </section>
  );
};
