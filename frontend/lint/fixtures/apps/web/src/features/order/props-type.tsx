import type { ComponentProps } from "react";

interface TotalProps {
  total: number;
}

type LabelProps = { text: string };

export function Total({ total }: TotalProps) {
  return <p>{total}</p>;
}

export function Label({ text, ...props }: LabelProps & Omit<ComponentProps<"p">, "children">) {
  return <p {...props}>{text}</p>;
}
