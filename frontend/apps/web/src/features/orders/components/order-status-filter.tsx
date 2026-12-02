import { buttonVariants } from "@frontend/ui/button";
import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { orderStatuses, orderStatusLabel } from "@/features/orders/order-status";
import type { OrderStatus } from "@/features/orders/order-status";

/** 選択中は secondary、それ以外は ghost の見た目にする。 */
const linkClassName = (isCurrent: boolean): string =>
  buttonVariants({ variant: isCurrent ? "secondary" : "ghost", size: "sm" });

/** 状態の絞り込み。選択中のリンクだけに aria-current="page" を付ける。 */
export const OrderStatusFilter = ({
  status,
}: {
  status: OrderStatus | undefined;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <nav aria-label={t("orders.list.filterLabel")}>
      <ul className="flex flex-wrap gap-2">
        <li>
          <Link
            to="/orders"
            // Router は search の部分一致で active を決めるため、status がないときだけ active にする。
            search={{ status: undefined }}
            activeOptions={{ explicitUndefined: true }}
            className={linkClassName(status === undefined)}
            aria-current={status === undefined ? "page" : undefined}
          >
            {t("orders.list.filterAll")}
          </Link>
        </li>
        {orderStatuses.map((value) => (
          <li key={value}>
            <Link
              to="/orders"
              search={{ status: value }}
              className={linkClassName(status === value)}
              aria-current={status === value ? "page" : undefined}
            >
              {orderStatusLabel(t, value)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};
