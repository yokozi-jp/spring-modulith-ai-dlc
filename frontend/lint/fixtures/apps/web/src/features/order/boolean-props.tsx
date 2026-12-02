import type { ReactElement } from "react";

interface FlagProps {
  open: boolean;
  isOpen: boolean;
}

export const Flag = ({ open, isOpen }: FlagProps): ReactElement => <p>{String(open && isOpen)}</p>;

export const Toggle = ({
  pending,
  canEdit,
  label,
}: { pending: boolean; canEdit?: boolean; label: string } & {
  selected?: boolean | undefined;
}): ReactElement => <p>{String(pending && canEdit === true) + label}</p>;
