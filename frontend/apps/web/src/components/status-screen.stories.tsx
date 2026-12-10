import type { Meta, StoryObj } from "@storybook/react-vite";

import { StatusScreen } from "./status-screen";

const meta = {
  component: StatusScreen,
  parameters: { layout: "fullscreen" },
  args: {
    heading: "ログアウトしました",
    link: { href: "/oauth2/authorization/web", label: "ログイン画面へ" },
  },
} satisfies Meta<typeof StatusScreen>;
export default meta;

export const HeadingOnly: StoryObj<typeof meta> = {};
export const WithDescription: StoryObj<typeof meta> = {
  args: { description: "ログインし直してください。" },
};
