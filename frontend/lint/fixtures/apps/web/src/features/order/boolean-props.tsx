interface FlagProps {
  open: boolean;
  isOpen: boolean;
}

export function Flag({ open, isOpen }: FlagProps) {
  return <p>{String(open && isOpen)}</p>;
}

export function Toggle({
  pending,
  canEdit,
  label,
}: { pending: boolean; canEdit?: boolean; label: string } & { selected?: boolean | undefined }) {
  return <p>{String(pending && canEdit === true) + label}</p>;
}
