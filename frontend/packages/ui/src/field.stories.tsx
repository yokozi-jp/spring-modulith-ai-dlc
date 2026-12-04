import type { Meta, StoryObj } from "@storybook/react-vite";

import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "./field";
import { Input } from "./input";
import { Label } from "./label";
import { NativeSelect, NativeSelectOption } from "./native-select";

const meta = { component: Field } satisfies Meta<typeof Field>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: () => (
    <Field>
      <FieldLabel htmlFor="name">名前</FieldLabel>
      <Input id="name" />
    </Field>
  ),
};

export const WithError: StoryObj<typeof meta> = {
  render: () => (
    <Field data-invalid>
      <FieldLabel htmlFor="email">メールアドレス</FieldLabel>
      <Input id="email" type="email" aria-invalid aria-describedby="email-error" />
      <FieldError id="email-error">形式が正しくありません</FieldError>
    </Field>
  ),
};

export const Select: StoryObj<typeof meta> = {
  render: () => (
    <Field>
      <Label htmlFor="role">役割</Label>
      <NativeSelect id="role" defaultValue="member">
        <NativeSelectOption value="admin">管理者</NativeSelectOption>
        <NativeSelectOption value="member">メンバー</NativeSelectOption>
      </NativeSelect>
    </Field>
  ),
};

export const Group: StoryObj<typeof meta> = {
  render: () => (
    <FieldSet>
      <FieldLegend>明細</FieldLegend>
      <Field>
        <FieldLabel htmlFor="quantity">数量</FieldLabel>
        <Input id="quantity" type="number" defaultValue={1} />
      </Field>
    </FieldSet>
  ),
};
