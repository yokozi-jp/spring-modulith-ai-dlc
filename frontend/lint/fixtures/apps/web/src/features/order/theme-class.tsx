import type { ReactElement } from "react";

export const ThemeClass = ({ label }: { label: string }): ReactElement => (
  <div className="bg-[var(--color-primary)]">{label}</div>
);
