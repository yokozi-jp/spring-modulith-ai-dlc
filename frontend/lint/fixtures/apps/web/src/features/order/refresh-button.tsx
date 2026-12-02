import { useListOrders } from "@frontend/api/endpoints/ordering/ordering";
import type { ReactElement } from "react";

export const RefreshButton = ({ label }: { label: string }): ReactElement => {
  const { refetch } = useListOrders();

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
