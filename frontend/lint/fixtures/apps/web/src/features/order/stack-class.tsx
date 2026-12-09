import type { ReactElement } from "react";

export const Stack = ({ label }: { label: string }): ReactElement => (
  <div className="flex flex-col gap-2 md:flex-row md:gap-4">
    <p className="animate-spin">{label}</p>
    <p className="size-10">{label}</p>
    <p className="group-hover:underline">{label}</p>
  </div>
);
