import { buttonVariants } from "@frontend/ui/button";
import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { orderStatuses, orderStatusLabel } from "@/features/orders/order-status";
import type { OrderStatus } from "@/features/orders/order-status";

/** 選択中は secondary と太字、それ以外は ghost にする。hover の色は secondary と同じなので、太字で選択中を示す。 */
const linkClassName = (isCurrent: boolean): string =>
  `${buttonVariants({ variant: isCurrent ? "secondary" : "ghost", size: "sm" })} aria-[current=page]:font-semibold`;

/** 状態の絞り込み。選択中のリンクだけに aria-current="page" を付ける。 */
export const OrderStatusFilter = ({
  status,
}: {
  status: OrderStatus | undefined;
}): ReactElement => {
  const { t } = useTranslation();
  const filters = [
    { value: undefined, label: t("orders.list.filterAll") },
    ...orderStatuses.map((value) => ({ value, label: orderStatusLabel(t, value) })),
  ];

  return (
    <nav aria-label={t("orders.list.filterLabel")}>
      <ul className="flex flex-wrap gap-2">
        {filters.map(({ value, label }) => {
          const isCurrent = status === value;
          return (
            <li key={value ?? "all"}>
              <Link
                to="/orders"
                search={{ status: value }}
                // Router は search の部分一致で active を決めるため、status がないときだけ active にする。
                activeOptions={{ explicitUndefined: true }}
                className={linkClassName(isCurrent)}
                aria-current={isCurrent ? "page" : undefined}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
