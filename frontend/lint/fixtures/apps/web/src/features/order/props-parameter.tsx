interface TotalProps {
  total: number;
}

export function Total(props: TotalProps) {
  return <p>{props.total}</p>;
}

export function Label(props: { text: string }) {
  return <p>{props.text}</p>;
}

export const field = {
  render: function FieldRender(props: TotalProps & { text: string }) {
    return <p>{props.text}</p>;
  },
};
