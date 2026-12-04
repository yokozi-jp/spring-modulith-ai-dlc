import type { Meta, StoryObj } from "@storybook/react-vite";

import { Primitive } from "./primitive";

const meta = { component: Primitive } satisfies Meta<typeof Primitive>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
