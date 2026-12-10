import type { Meta } from "@storybook/react-vite";

import {
  loadFailedHandlers,
  memberHandlers,
  membershipHandlers,
  noMembershipHandlers,
} from "./fixtures";
import { RouteScreen } from "./route-screen";
import { routeStory } from "./route-story";

const meta = {
  component: RouteScreen,
  // 画面の story が持つ args は path だけで、画面の中に callback も play もない。操作の確かめは Vitest が受け持つ。
  parameters: { layout: "fullscreen", controls: { disable: true }, actions: { disable: true } },
} satisfies Meta<typeof RouteScreen>;
export default meta;

export const Home = { ...routeStory("/", []), name: "ホーム" };
export const Members = { ...routeStory("/members", memberHandlers), name: "メンバーの管理" };
export const Tenants = { ...routeStory("/tenants", membershipHandlers), name: "テナントの選択" };
export const TenantsWaiting = {
  ...routeStory("/tenants", noMembershipHandlers),
  name: "テナントの選択（所属なし）",
};
export const LoggedOut = { ...routeStory("/logged-out", []), name: "ログアウト後" };
export const LoginFailed = { ...routeStory("/login-failed", []), name: "ログインの失敗" };
export const SessionExpired = {
  ...routeStory("/session-expired", []),
  name: "ログインの有効期限切れ",
};
export const TenantChanged = {
  ...routeStory("/tenant-changed", []),
  name: "別のタブでのテナントの切り替わり",
};
export const NotFound = { ...routeStory("/no-such-page", []), name: "存在しない URL" };
export const LoadFailed = {
  ...routeStory("/members", loadFailedHandlers),
  name: "画面の読み込みの失敗",
};
