/* @vitest-environment jsdom */

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { Toaster, toast } from "./toast";

describe("Toaster", () => {
  it("呼び出し側が渡した名前で通知の領域と閉じるボタンを出し、閉じるボタンで通知を閉じる", async () => {
    const user = userEvent.setup();
    render(<Toaster label="通知" closeLabel="通知を閉じる" />);

    act(() => {
      toast.add({ title: "保存しました", description: "一覧に戻ります。", type: "success" });
    });

    const notice = within(screen.getByRole("region", { name: "通知" })).getByRole("dialog", {
      name: "保存しました",
    });
    expect(notice.textContent).toContain("一覧に戻ります。");
    // 閉じるボタンは、通知の領域にポインタか focus がある間だけ読み上げの対象になる（Base UI）。
    await user.hover(notice);
    await user.click(within(notice).getByRole("button", { name: "通知を閉じる" }));
    await expect.poll(() => screen.queryByRole("dialog", { name: "保存しました" })).toBeNull();
  });
});
