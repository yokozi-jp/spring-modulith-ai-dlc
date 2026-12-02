import type { ProductSummaryResponse } from "@frontend/api/models";
import { Button } from "@frontend/ui/button";
import { FieldLegend, FieldSet } from "@frontend/ui/field";
import { Input } from "@frontend/ui/input";
import { NativeSelect, NativeSelectOption } from "@frontend/ui/native-select";
import { useTranslation } from "react-i18next";

import { LabeledField } from "@/features/orders/components/labeled-field";
import { firstErrorMessage, productOptions, withFieldGroup } from "@/features/orders/form";
import { newLine, quantityMax, quantityMin } from "@/features/orders/schemas";
import type { OrderLinesValues } from "@/features/orders/schemas";
import type { ServerFieldErrors } from "@/features/orders/server-errors";

interface OrderLinesFieldsProps {
  idPrefix: string;
  products: readonly ProductSummaryResponse[];
  serverErrors: ServerFieldErrors;
  onFieldChange: (name: string) => void;
}

const defaultValues: OrderLinesValues = { lines: [] };
const defaultProps: OrderLinesFieldsProps = {
  idPrefix: "",
  products: [],
  serverErrors: { fields: {}, others: [] },
  // oxlint-disable-next-line eslint/no-empty-function -- withFieldGroup の props は型を与えるだけで、この関数は呼ばれない。
  onFieldChange: () => {},
};

/** 作成と明細の変更が共有する明細の入力欄。送信時の検証とサーバーの 400 の両方を欄の直下に出す。 */
export const OrderLinesFields = withFieldGroup({
  defaultValues,
  props: defaultProps,
  // oxlint-disable-next-line eslint/func-name-matching -- React の component として hook を呼ぶため、名前を大文字で始める。
  render: function OrderLinesFieldsRender({
    group,
    idPrefix,
    products,
    serverErrors,
    onFieldChange,
  }) {
    const { t } = useTranslation();
    const message = (name: string, errors: readonly unknown[]): string | undefined =>
      firstErrorMessage(errors) ?? serverErrors.fields[name];

    return (
      <group.Field name="lines" mode="array">
        {(linesField) => {
          const linesError = message("lines", linesField.state.meta.errors);
          return (
            <FieldSet>
              <FieldLegend>{t("orders.fields.lines")}</FieldLegend>
              {linesError === undefined ? undefined : (
                <p id={`${idPrefix}-lines-error`} className="text-sm text-destructive">
                  {linesError}
                </p>
              )}
              {linesField.state.value.map((line, index) => {
                const number = index + 1;
                const productName = `lines[${index}].productId` as const;
                const quantityName = `lines[${index}].quantity` as const;
                return (
                  <FieldSet key={line.rowKey} className="flex-row flex-wrap items-end">
                    <FieldLegend variant="label">
                      {t("orders.form.lineLegend", { number })}
                    </FieldLegend>
                    <group.Field name={productName}>
                      {(field) => {
                        const id = `${idPrefix}-line-${index}-product`;
                        const error = message(productName, field.state.meta.errors);
                        return (
                          <LabeledField id={id} label={t("orders.fields.product")} error={error}>
                            {(control) => (
                              <NativeSelect
                                {...control}
                                required
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(event) => {
                                  field.handleChange(event.target.value);
                                  onFieldChange(productName);
                                }}
                              >
                                <NativeSelectOption value="">
                                  {t("orders.form.selectProduct")}
                                </NativeSelectOption>
                                {productOptions(t, products, line.productId).map((option) => (
                                  <NativeSelectOption
                                    key={option.productId}
                                    value={option.productId}
                                  >
                                    {option.label}
                                  </NativeSelectOption>
                                ))}
                              </NativeSelect>
                            )}
                          </LabeledField>
                        );
                      }}
                    </group.Field>
                    <group.Field name={quantityName}>
                      {(field) => {
                        const id = `${idPrefix}-line-${index}-quantity`;
                        const error = message(quantityName, field.state.meta.errors);
                        return (
                          <LabeledField id={id} label={t("orders.fields.quantity")} error={error}>
                            {(control) => (
                              <Input
                                {...control}
                                type="number"
                                inputMode="numeric"
                                required
                                min={quantityMin}
                                max={quantityMax}
                                step={1}
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(event) => {
                                  field.handleChange(event.target.value);
                                  onFieldChange(quantityName);
                                }}
                              />
                            )}
                          </LabeledField>
                        );
                      }}
                    </group.Field>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        linesField.removeValue(index);
                        onFieldChange("lines");
                      }}
                    >
                      {t("orders.form.removeLine", { number })}
                    </Button>
                  </FieldSet>
                );
              })}
              <Button
                type="button"
                variant="outline"
                className="self-start"
                onClick={() => {
                  linesField.pushValue(newLine());
                  onFieldChange("lines");
                }}
              >
                {t("orders.form.addLine")}
              </Button>
            </FieldSet>
          );
        }}
      </group.Field>
    );
  },
});
