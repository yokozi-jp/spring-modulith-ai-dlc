import { createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

import { TenantChangedNotice } from "@/components/tenant-changed-notice";

// 別のタブがテナントを切り替えた後に、古い画面の要求が 403 の不一致になると、ここへ移る（ADR-153）。
const TenantChangedPage = (): ReactElement => <TenantChangedNotice placement="screen" />;

export const Route = createFileRoute("/tenant-changed")({ component: TenantChangedPage });
