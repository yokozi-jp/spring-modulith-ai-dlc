import type { Meta, StoryObj } from "@storybook/react-vite";

import { Button } from "./button";
import { Toaster, toast } from "./toast";

const meta = {
  component: Toaster,
  args: { label: "通知", closeLabel: "通知を閉じる" },
} satisfies Meta<typeof Toaster>;
export default meta;

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <>
      <div className="flex gap-2">
        <Button
          onClick={() => {
            toast.add({ title: "役割を変更しました。", type: "success" });
          }}
        >
          成功
        </Button>
        <Button
          variant="destructive"
          onClick={() => {
            toast.add({
              title: "テナントには管理者が必要です",
              description: "ほかの利用者を管理者にしてから操作してください。",
              type: "error",
              timeout: 0,
              priority: "high",
            });
          }}
        >
          失敗
        </Button>
      </div>
      <Toaster {...args} />
    </>
  ),
};
