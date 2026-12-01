export function Flags({
  isOpen,
  hasError,
  canEdit,
  shouldFocus,
  value,
}: {
  isOpen: boolean;
  hasError: boolean;
  canEdit: boolean;
  shouldFocus?: boolean;
  value: boolean | string;
}) {
  return <p>{String(isOpen && hasError && canEdit && shouldFocus === true && value !== "")}</p>;
}
