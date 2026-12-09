import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Badge } from "./badge";

// cva の variant は、Storybook の docgen が選択肢を読み取れず Controls が「Set object」になる。
// 選択肢は Record の型で部品の型と突き合わせ、足し忘れと余計な値を型エラーにする。
const variants = {
  default: true,
  secondary: true,
  destructive: true,
  outline: true,
  ghost: true,
  link: true,
} satisfies Record<NonNullable<ComponentProps<typeof Badge>["variant"]>, true>;

const meta = {
  component: Badge,
  args: { children: "確定" },
  argTypes: { variant: { control: "select", options: Object.keys(variants) } },
} satisfies Meta<typeof Badge>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
export const Secondary: StoryObj<typeof meta> = { args: { variant: "secondary" } };
export const Destructive: StoryObj<typeof meta> = { args: { variant: "destructive" } };
export const Outline: StoryObj<typeof meta> = { args: { variant: "outline" } };
