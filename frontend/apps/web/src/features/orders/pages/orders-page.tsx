import { getListOrdersSuspenseQueryOptions } from "@frontend/api/endpoints/ordering/ordering";
import { buttonVariants } from "@frontend/ui/button";
import { getRouteApi, Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { useSuspenseQuery } from "@/api/use-suspense-query";
import { OrderStatusFilter } from "@/features/orders/components/order-status-filter";
import { OrdersTable } from "@/features/orders/components/orders-table";
import { listOrdersParams } from "@/features/orders/order-status";

const routeApi = getRouteApi("/_authenticated/_tenant/orders/");

export const OrdersPage = (): ReactElement => {
  const { t } = useTranslation();
  const { status } = routeApi.useLoaderDeps();
  const { data } = useSuspenseQuery(getListOrdersSuspenseQueryOptions(listOrdersParams(status)));
  const { items } = data.data;

  return (
    <section className="flex flex-col gap-6 px-6 py-10 sm:px-10" aria-labelledby="orders-heading">
      <title>{t("orders.list.title")}</title>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 id="orders-heading" className="text-2xl font-semibold">
          {t("orders.list.title")}
        </h1>
        <Link to="/orders/new" className={buttonVariants()}>
          {t("orders.list.create")}
        </Link>
      </div>
      <OrderStatusFilter status={status} />
      {items.length === 0 ? (
        <p className="text-muted-foreground">{t("orders.list.empty")}</p>
      ) : (
        <OrdersTable items={items} />
      )}
    </section>
  );
};
