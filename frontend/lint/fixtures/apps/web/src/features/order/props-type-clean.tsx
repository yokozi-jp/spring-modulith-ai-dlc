import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ComponentProps, ReactElement } from "react";

export const Failure = ({
  text,
  error,
  ...props
}: { text: string } & ErrorComponentProps & Omit<ComponentProps<"p">, "children">): ReactElement => (
  <p {...props}>{text + String(error)}</p>
);
