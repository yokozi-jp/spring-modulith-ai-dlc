import type { TenantMemberResponse } from "@frontend/api/models";
import { Button } from "@frontend/ui/button";
import type { DataTableColumn } from "@frontend/ui/data-table";
import { DataTable } from "@frontend/ui/data-table";
import { NativeSelect, NativeSelectOption } from "@frontend/ui/native-select";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

const roles = ["ADMIN", "MEMBER"] as const;

const roleLabels = {
  ADMIN: "tenancy.members.role.admin",
  MEMBER: "tenancy.members.role.member",
} as const satisfies Record<(typeof roles)[number], string>;

export const MembersTable = ({
  items,
  page,
  limit,
  totalItems,
  onPageChange,
  isPending,
  onChangeRole,
  onRemove,
}: {
  items: readonly TenantMemberResponse[];
  page: number;
  limit: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  isPending: boolean;
  onChangeRole: (userId: string, role: string) => void;
  onRemove: (userId: string) => void;
}): ReactElement => {
  const { t } = useTranslation();

  const columns: DataTableColumn<TenantMemberResponse>[] = [
    {
      id: "userId",
      header: t("tenancy.members.userId"),
      renderCell: (member) => <code>{member.userId}</code>,
    },
    {
      id: "role",
      header: t("tenancy.members.roleColumn"),
      renderCell: (member) => (
        <NativeSelect
          aria-label={t("tenancy.members.roleOf", { userId: member.userId })}
          value={member.role}
          disabled={isPending}
          onChange={(event) => {
            onChangeRole(member.userId, event.currentTarget.value);
          }}
        >
          {roles.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {t(roleLabels[value])}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ),
    },
    {
      id: "action",
      header: t("tenancy.members.actionColumn"),
      renderCell: (member) => (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          disabled={isPending}
          onClick={() => {
            onRemove(member.userId);
          }}
        >
          {t("tenancy.members.remove", { userId: member.userId })}
        </Button>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={items}
      getRowId={(member) => member.userId}
      page={page}
      limit={limit}
      totalItems={totalItems}
      onPageChange={onPageChange}
      labels={{
        pagination: t("pagination.label"),
        firstPage: t("pagination.first"),
        previousPage: t("pagination.previous"),
        nextPage: t("pagination.next"),
        lastPage: t("pagination.last"),
        pageStatus: (current, pageCount) => t("pagination.status", { page: current, pageCount }),
      }}
    />
  );
};
