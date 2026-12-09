import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "./button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";

const meta = { component: Empty } satisfies Meta<typeof Empty>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Empty {...args}>
      <EmptyHeader>
        <EmptyTitle>データがありません</EmptyTitle>
        <EmptyDescription>条件を変えて、もう一度探してください。</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>条件を変える</Button>
      </EmptyContent>
    </Empty>
  ),
};
