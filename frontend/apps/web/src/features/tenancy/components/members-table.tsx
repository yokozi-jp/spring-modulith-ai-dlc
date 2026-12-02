import type { TenantMemberResponse } from "@frontend/api/models";
import { Button } from "@frontend/ui/button";
import { NativeSelect, NativeSelectOption } from "@frontend/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@frontend/ui/table";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

const roles = ["ADMIN", "MEMBER"] as const;

const roleLabels = {
  ADMIN: "tenancy.members.role.admin",
  MEMBER: "tenancy.members.role.member",
} as const satisfies Record<(typeof roles)[number], string>;

export const MembersTable = ({
  items,
  isPending,
  onChangeRole,
  onRemove,
}: {
  items: readonly TenantMemberResponse[];
  isPending: boolean;
  onChangeRole: (userId: string, role: string) => void;
  onRemove: (userId: string) => void;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t("tenancy.members.userId")}</TableHead>
          <TableHead scope="col">{t("tenancy.members.roleColumn")}</TableHead>
          <TableHead scope="col">{t("tenancy.members.actionColumn")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map(({ userId, role }) => (
          <TableRow key={userId}>
            <TableCell>
              <code>{userId}</code>
            </TableCell>
            <TableCell>
              <NativeSelect
                aria-label={t("tenancy.members.roleOf", { userId })}
                value={role}
                disabled={isPending}
                onChange={(event) => {
                  onChangeRole(userId, event.currentTarget.value);
                }}
              >
                {roles.map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    {t(roleLabels[value])}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </TableCell>
            <TableCell>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isPending}
                onClick={() => {
                  onRemove(userId);
                }}
              >
                {t("tenancy.members.remove", { userId })}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
