import { Field, FieldError, FieldLabel } from "@frontend/ui/field";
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
    <Field className="w-auto" data-invalid={error === undefined ? undefined : true}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children(
        error === undefined ? { id } : { id, "aria-invalid": true, "aria-describedby": errorId },
      )}
      <FieldError id={errorId}>{error}</FieldError>
    </Field>
  );
};
