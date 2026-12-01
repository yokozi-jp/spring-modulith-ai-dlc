export function DialogContent({
  showCloseButton,
  inset,
}: {
  showCloseButton?: boolean;
  inset?: boolean;
}) {
  return <div>{String(showCloseButton === true && inset === true)}</div>;
}
