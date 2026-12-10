import { Toaster } from "@frontend/ui/toast";
import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";

export const RootLayout = ({ label }: { label: string }): ReactElement => (
  <Toaster label={label} closeLabel={label} />
);

export const rootQuery = { useSuspenseQuery };

export { Toaster } from "@frontend/ui/toast";
