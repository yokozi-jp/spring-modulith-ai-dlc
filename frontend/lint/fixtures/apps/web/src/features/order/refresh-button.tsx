import { useListTenantMembers } from "@frontend/api/endpoints/tenancy/tenancy";
import type { ReactElement } from "react";

export const RefreshButton = ({ label }: { label: string }): ReactElement => {
  const { refetch } = useListTenantMembers();

  return (
    <button
      type="button"
      onClick={() => {
        void refetch();
      }}
    >
      {label}
    </button>
  );
};
