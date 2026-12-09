import type { Meta, StoryObj } from "@storybook/react-vite";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "./sheet";

const meta = { component: Sheet } satisfies Meta<typeof Sheet>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Sheet {...args} defaultOpen>
      <SheetContent>
        <SheetTitle>Title</SheetTitle>
        <SheetDescription>Description</SheetDescription>
      </SheetContent>
    </Sheet>
  ),
};
