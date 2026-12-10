import type { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { expect } from "vite-plus/test";

/**
 * ルートの Toaster に出た、見える失敗の通知を見出しで探し、説明を読む。閉じるボタンの名前は packages/ui の toast.test.tsx が確かめる。
 * Base UI は、優先度の高い通知を aria-hidden の alertdialog で描き、読み上げを通知の領域の外の見えない role="alert" の写しに任せる。
 * role="alert" で探すと見えない写しを読むので、通知の領域の中を hidden の要素も含めて探す。
 * aria-hidden の中では aria-labelledby から名前が付かないので、通知は見出しの heading から探す。
 */
export const findFailureNotice = async (heading: string): Promise<string | null> => {
  const region = await screen.findByRole("region", { name: "通知" });
  const title = await within(region).findByRole("heading", { name: heading, hidden: true });
  const notice = within(region)
    .getAllByRole("alertdialog", { hidden: true })
    .find((candidate) => candidate.contains(title));
  if (notice === undefined) {
    throw new Error(`見出し「${heading}」は失敗の通知の中にない。`);
  }
  return within(notice).getByRole("paragraph", { hidden: true }).textContent;
};

/** 見える成功の通知を見出しで探す。成功の通知は優先度が低く、aria-hidden にならないので、名前で探せる。 */
export const findSuccessNotice = async (heading: string): Promise<HTMLElement> =>
  within(await screen.findByRole("region", { name: "通知" })).findByRole("dialog", {
    name: heading,
  });

/** mutation が終わるのを待ってから、通知が 1 つも出ていないことを確かめる。 */
export const expectNoNoticeAfterMutations = async (queryClient: QueryClient): Promise<void> => {
  await waitFor(() => {
    expect(queryClient.isMutating()).toBe(0);
  });
  const region = within(screen.getByRole("region", { name: "通知" }));
  expect(region.queryAllByRole("alertdialog", { hidden: true })).toHaveLength(0);
  expect(region.queryAllByRole("dialog", { hidden: true })).toHaveLength(0);
};
