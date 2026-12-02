import { Label } from "@frontend/ui/label";
import type { ComponentProps, ReactElement } from "react";

/**
 * ラベルと入力欄と、欄の直下の誤りの文言を並べる。
 * 入力欄には、id と、誤りがあるときの aria-invalid と aria-describedby（誤りの文言の id）を children の引数で渡すので、入力欄へ広げて使う。
 */
export const LabeledField = ({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error: string | undefined;
  children: (
    control: Pick<ComponentProps<"input">, "id" | "aria-invalid" | "aria-describedby">,
  ) => ReactElement;
}): ReactElement => {
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      {children(
        error === undefined ? { id } : { id, "aria-invalid": true, "aria-describedby": errorId },
      )}
      {error === undefined ? undefined : (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
};
