import { Label } from "@frontend/ui/label";
import type { ReactElement, ReactNode } from "react";

/** ラベルと入力欄と、欄の直下の誤りの文言を並べる。誤りの id は `${id}-error` で、入力欄の aria-describedby が指す。 */
export const LabeledField = ({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error: string | undefined;
  children: ReactNode;
}): ReactElement => (
  <div className="flex flex-col gap-1">
    <Label htmlFor={id}>{label}</Label>
    {children}
    {error === undefined ? undefined : (
      <p id={`${id}-error`} className="text-sm text-destructive">
        {error}
      </p>
    )}
  </div>
);
