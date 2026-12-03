import type { Meta, StoryObj } from "@storybook/react-vite";

import { Badge } from "./badge";

const meta = { component: Badge, args: { children: "確定" } } satisfies Meta<typeof Badge>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
export const Secondary: StoryObj<typeof meta> = { args: { variant: "secondary" } };
export const Destructive: StoryObj<typeof meta> = { args: { variant: "destructive" } };
export const Outline: StoryObj<typeof meta> = { args: { variant: "outline" } };
