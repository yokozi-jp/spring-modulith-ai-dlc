import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "./button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "./empty";

const meta = { component: Empty } satisfies Meta<typeof Empty>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Empty {...args}>
      <EmptyHeader>
        <EmptyTitle>注文がありません</EmptyTitle>
        <EmptyDescription>最初の注文を作成してください。</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>注文を作成する</Button>
      </EmptyContent>
    </Empty>
  ),
};
