import type { Meta, StoryObj } from "@storybook/react-vite";

import { SidebarUser } from "./sidebar-user";

const meta = {
  component: SidebarUser,
  args: { name: "Test User", email: "test-user@example.test" },
} satisfies Meta<typeof SidebarUser>;
export default meta;

export const Default: StoryObj<typeof meta> = {};
export const Japanese: StoryObj<typeof meta> = {
  args: { name: "山田 太郎", email: "yamada@example.test" },
};
export const EmailOnly: StoryObj<typeof meta> = { args: { name: undefined } };
export const LongValues: StoryObj<typeof meta> = {
  args: {
    name: "Very Long Display Name That Does Not Fit In The Sidebar Width",
    email: "very-long-email-address-that-does-not-fit-in-the-sidebar@example.test",
  },
};
