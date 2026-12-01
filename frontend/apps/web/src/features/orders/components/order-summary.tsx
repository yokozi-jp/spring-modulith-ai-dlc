import type { OrderDetailsResponse } from "@frontend/api/models";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { orderStatusLabel } from "@/features/orders/order-status";

import { PaymentStatus } from "./payment-status";

// この画面は作成の時刻を出さない。出すときは ADR-047 に従い Temporal.Instant で読む。
// 決済の状態は、注文の要約の後に別の見出しの欄で出す。
export const OrderSummary = ({
  order,
  orderId,
}: {
  order: OrderDetailsResponse;
  orderId: string;
}): ReactElement => {
  const { t } = useTranslation();

  return (
    <>
      <dl className="grid max-w-md grid-cols-2 gap-x-4 gap-y-2">
        <dt className="text-muted-foreground">{t("orders.fields.customerOrderCode")}</dt>
        <dd>{order.customerOrderCode}</dd>
        <dt className="text-muted-foreground">{t("orders.fields.status")}</dt>
        <dd>{orderStatusLabel(t, order.status)}</dd>
        <dt className="text-muted-foreground">{t("orders.fields.totalAmount")}</dt>
        <dd>{t("orders.amount", { value: order.totalAmount })}</dd>
      </dl>
      {/* 注文の状態が変わったら作り直し、確定の直後から読み直しの期間を数え直す。 */}
      <PaymentStatus key={order.status} orderId={orderId} orderStatus={order.status} />
    </>
  );
};
