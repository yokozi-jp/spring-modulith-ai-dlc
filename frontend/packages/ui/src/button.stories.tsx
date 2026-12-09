import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";

import { Button } from "./button";

type Props = ComponentProps<typeof Button>;
// cva の variant と size は、Storybook の docgen が選択肢を読み取れず Controls が「Set object」になる。
// 選択肢は Record の型で部品の型と突き合わせ、足し忘れと余計な値を型エラーにする。
const variants = {
  default: true,
  outline: true,
  secondary: true,
  ghost: true,
  destructive: true,
  link: true,
} satisfies Record<NonNullable<Props["variant"]>, true>;
const sizes = {
  default: true,
  xs: true,
  sm: true,
  lg: true,
  icon: true,
  "icon-xs": true,
  "icon-sm": true,
  "icon-lg": true,
} satisfies Record<NonNullable<Props["size"]>, true>;

const meta = {
  component: Button,
  args: { children: "Button" },
  argTypes: {
    variant: { control: "select", options: Object.keys(variants) },
    size: { control: "select", options: Object.keys(sizes) },
  },
} satisfies Meta<typeof Button>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
export const Outline: StoryObj<typeof meta> = { args: { variant: "outline" } };
export const Destructive: StoryObj<typeof meta> = { args: { variant: "destructive" } };
