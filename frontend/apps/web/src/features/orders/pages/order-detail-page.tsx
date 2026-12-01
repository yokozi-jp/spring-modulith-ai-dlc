import { getRouteApi, Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { ProblemNotice } from "@/components/problem-notice";
import { ConflictChoices } from "@/features/orders/components/conflict-choices";
import { OrderLinesEditor } from "@/features/orders/components/order-lines-editor";
import { OrderLinesTable } from "@/features/orders/components/order-lines-table";
import { OrderStatusButtons } from "@/features/orders/components/order-status-buttons";
import { OrderSummary } from "@/features/orders/components/order-summary";
import { useOrderDetail } from "@/features/orders/hooks/use-order-detail";

const routeApi = getRouteApi("/_authenticated/_tenant/orders/$orderId/");

export const OrderDetailPage = (): ReactElement => {
  const { t } = useTranslation();
  const { orderId } = routeApi.useParams();
  const { order, products, editor, actions, notice, editable } = useOrderDetail(orderId);
  const code = order.customerOrderCode ?? t("orders.missingValue");

  return (
    <section
      className="flex flex-col gap-6 px-6 py-10 sm:px-10"
      aria-labelledby="order-detail-heading"
    >
      <title>{t("orders.detail.title", { code })}</title>
      <Link to="/orders" className="self-start underline-offset-4 hover:underline">
        {t("orders.detail.backToList")}
      </Link>
      <h1 id="order-detail-heading" className="text-2xl font-semibold">
        {t("orders.detail.title", { code })}
      </h1>
      <ProblemNotice notice={notice} />
      {editor.conflict && editable ? (
        <ConflictChoices onDiscard={editor.handleDiscard} onReapply={editor.handleReapply} />
      ) : undefined}
      <OrderSummary order={order} orderId={orderId} />
      <h2 className="text-xl font-semibold">{t("orders.detail.linesHeading")}</h2>
      <OrderLinesTable lines={order.lines} products={products} />
      {editable ? (
        <>
          <OrderLinesEditor editor={editor} products={products} />
          <OrderStatusButtons onConfirm={actions.handleConfirm} onCancel={actions.handleCancel} />
        </>
      ) : undefined}
    </section>
  );
};
