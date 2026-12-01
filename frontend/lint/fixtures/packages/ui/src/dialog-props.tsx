import type { ReactElement } from "react";

export const DialogContent = ({
  showCloseButton,
  inset,
}: {
  showCloseButton?: boolean;
  inset?: boolean;
}): ReactElement => <div>{String(showCloseButton === true && inset === true)}</div>;
