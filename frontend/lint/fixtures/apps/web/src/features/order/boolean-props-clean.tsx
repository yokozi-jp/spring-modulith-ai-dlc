import type { ReactElement } from "react";

export const Flags = ({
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
}): ReactElement => (
  <p>{String(isOpen && hasError && canEdit && shouldFocus === true && value !== "")}</p>
);
