import type { FC, ReactElement } from "react";

interface TotalProps {
  total: number;
}

export const Total = (props: TotalProps): ReactElement => <p>{props.total}</p>;

export const Label = (props: { text: string }): ReactElement => <p>{props.text}</p>;

export const Badge = ((props: TotalProps): ReactElement => <p>{props.total}</p>) as FC<TotalProps>;

export const field = {
  render: function FieldRender(props: TotalProps & { text: string }): ReactElement {
    return <p>{props.text}</p>;
  },
};
