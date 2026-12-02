import { Label } from "@frontend/ui/label";
import { cn } from "@frontend/ui/lib/utils";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import type { ComponentProps, ReactElement } from "react";

const fieldVariants = cva("group/field flex w-full gap-2 data-[invalid=true]:text-destructive", {
  variants: {
    orientation: {
      vertical: "flex-col *:w-full [&>.sr-only]:w-auto",
      horizontal:
        "flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
      responsive:
        "flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px",
    },
  },
  defaultVariants: {
    orientation: "vertical",
  },
});

const Field = ({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<"div"> & VariantProps<typeof fieldVariants>): ReactElement => (
  <div
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- shadcn の Field は、ラベルと入力欄と誤りを束ねる div で、fieldset ではない。
    role="group"
    data-slot="field"
    data-orientation={orientation}
    className={cn(fieldVariants({ orientation }), className)}
    {...props}
  />
);

const FieldLabel = ({ className, ...props }: ComponentProps<typeof Label>): ReactElement => (
  // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- htmlFor は使う側が渡す。
  <Label
    data-slot="field-label"
    className={cn(
      "group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50",
      className,
    )}
    {...props}
  />
);

/** 誤りがないときは何も描画しない。誤りは role="alert" で、出た時点で読み上げられる。 */
const FieldError = ({
  className,
  children,
  ...props
}: ComponentProps<"div">): ReactElement | undefined =>
  children === undefined ? undefined : (
    <div
      role="alert"
      data-slot="field-error"
      className={cn("text-sm font-normal text-destructive", className)}
      {...props}
    >
      {children}
    </div>
  );

const FieldSet = ({ className, ...props }: ComponentProps<"fieldset">): ReactElement => (
  <fieldset
    data-slot="field-set"
    className={cn(
      "flex flex-col gap-4 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3",
      className,
    )}
    {...props}
  />
);

const FieldLegend = ({
  className,
  variant = "legend",
  ...props
}: ComponentProps<"legend"> & { variant?: "legend" | "label" }): ReactElement => (
  <legend
    data-slot="field-legend"
    data-variant={variant}
    className={cn(
      "mb-1.5 font-medium data-[variant=label]:text-sm data-[variant=legend]:text-base",
      className,
    )}
    {...props}
  />
);

export { Field, FieldError, FieldLabel, FieldLegend, FieldSet };
