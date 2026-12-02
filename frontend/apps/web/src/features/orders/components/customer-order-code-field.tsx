import { Input } from "@frontend/ui/input";
import { useTranslation } from "react-i18next";

import { LabeledField } from "@/features/orders/components/labeled-field";
import { firstErrorMessage, withFieldGroup } from "@/features/orders/form";
import { customerOrderCodeMax } from "@/features/orders/schemas";

const defaultProps: {
  idPrefix: string;
  serverError: string | undefined;
  onFieldChange: (name: string) => void;
} = {
  idPrefix: "",
  serverError: undefined,
  // oxlint-disable-next-line eslint/no-empty-function -- withFieldGroup の props は型を与えるだけで、この関数は呼ばれない。
  onFieldChange: () => {},
};

/** 作成の客先注文番号の入力欄。409 では重複と断定できないため aria-invalid を付けない。 */
export const CustomerOrderCodeField = withFieldGroup({
  defaultValues: { customerOrderCode: "" },
  props: defaultProps,
  // oxlint-disable-next-line eslint/func-name-matching -- React の component として hook を呼ぶため、名前を大文字で始める。
  render: function CustomerOrderCodeFieldRender({ group, idPrefix, serverError, onFieldChange }) {
    const { t } = useTranslation();
    const id = `${idPrefix}-customer-order-code`;

    return (
      <group.Field name="customerOrderCode">
        {(field) => {
          const error = firstErrorMessage(field.state.meta.errors) ?? serverError;
          return (
            <LabeledField id={id} label={t("orders.fields.customerOrderCode")} error={error}>
              <Input
                id={id}
                className="max-w-sm"
                required
                maxLength={customerOrderCodeMax}
                autoComplete="off"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  field.handleChange(event.target.value);
                  onFieldChange("customerOrderCode");
                }}
                {...(error === undefined
                  ? {}
                  : { "aria-invalid": true, "aria-describedby": `${id}-error` })}
              />
            </LabeledField>
          );
        }}
      </group.Field>
    );
  },
});
