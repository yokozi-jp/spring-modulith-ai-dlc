import type { Meta, StoryObj } from "@storybook/react-vite";

import { Card, CardContent } from "./card";

const meta = { component: Card } satisfies Meta<typeof Card>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Card {...args}>
      <CardContent>カードの中身</CardContent>
    </Card>
  ),
};
export const Small: StoryObj<typeof meta> = { ...Default, args: { size: "sm" } };
