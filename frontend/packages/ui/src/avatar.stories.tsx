import type { Meta, StoryObj } from "@storybook/react-vite";

import { Avatar, AvatarFallback } from "./avatar";

const meta = { component: Avatar } satisfies Meta<typeof Avatar>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Avatar {...args}>
      <AvatarFallback>T</AvatarFallback>
    </Avatar>
  ),
};
