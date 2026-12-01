import { useQueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";

export const RefreshButton = ({ label }: { label: string }): ReactElement => {
  const queryClient = useQueryClient();

  return (
    <button
      type="button"
      onClick={() => {
        void queryClient.invalidateQueries({ queryKey: ["orders"] });
      }}
    >
      {label}
    </button>
  );
};
