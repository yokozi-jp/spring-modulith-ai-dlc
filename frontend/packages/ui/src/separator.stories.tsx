import type { Meta, StoryObj } from "@storybook/react-vite";

import { Separator } from "./separator";

const meta = {
  component: Separator,
  args: { orientation: "vertical" },
  render: (args) => (
    <div className="flex h-6 items-center gap-2 text-sm">
      <span>メニュー</span>
      <Separator {...args} />
      <span>メンバー管理</span>
    </div>
  ),
} satisfies Meta<typeof Separator>;
export default meta;

export const Vertical: StoryObj<typeof meta> = {};
