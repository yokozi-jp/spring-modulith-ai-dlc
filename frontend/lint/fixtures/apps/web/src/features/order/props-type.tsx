import type { ComponentProps, ReactElement } from "react";

interface TotalProps {
  total: number;
}

type LabelProps = { text: string };

export const Total = ({ total }: TotalProps): ReactElement => <p>{total}</p>;

export const Label = ({
  text,
  ...props
}: LabelProps & Omit<ComponentProps<"p">, "children">): ReactElement => <p {...props}>{text}</p>;
