import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ComponentProps } from "react";

export function Failure({
  text,
  error,
  ...props
}: { text: string } & ErrorComponentProps & Omit<ComponentProps<"p">, "children">) {
  return <p {...props}>{text + String(error)}</p>;
}
