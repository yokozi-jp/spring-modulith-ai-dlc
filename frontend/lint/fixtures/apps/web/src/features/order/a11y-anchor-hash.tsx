import type { ReactElement } from "react";

export const A11yAnchorHash = ({ label }: { label: string }): ReactElement => (
  <a href="#">{label}</a>
);
