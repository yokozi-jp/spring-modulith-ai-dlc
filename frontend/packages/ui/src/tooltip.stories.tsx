import type { Meta, StoryObj } from "@storybook/react-vite";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip";

const meta = { component: Tooltip } satisfies Meta<typeof Tooltip>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  args: { defaultOpen: true },
  render: (args) => (
    <TooltipProvider>
      <Tooltip {...args}>
        <TooltipTrigger>Hover</TooltipTrigger>
        <TooltipContent>Tooltip</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ),
};
