import { Toaster } from "@frontend/ui/toast";
import type { ReactElement } from "react";

export const RootLayout = ({ label }: { label: string }): ReactElement => (
  <Toaster label={label} closeLabel={label} />
);
