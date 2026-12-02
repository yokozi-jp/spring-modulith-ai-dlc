import type { OrderSummaryResponse } from "@frontend/api/models";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@frontend/ui/table";
import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { orderStatusLabel } from "@/features/orders/order-status";

// この画面は作成の時刻を出さない。出すときは ADR-047 に従い Temporal.Instant で読む。
export const OrdersTable = ({ items }: { items: OrderSummaryResponse[] }): ReactElement => {
  const { t } = useTranslation();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t("orders.fields.customerOrderCode")}</TableHead>
          <TableHead scope="col">{t("orders.fields.status")}</TableHead>
          <TableHead scope="col" className="text-right">
            {t("orders.fields.totalAmount")}
          </TableHead>
          <TableHead scope="col">{t("orders.list.detailColumn")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.orderId}>
            <TableCell>{item.customerOrderCode}</TableCell>
            <TableCell>{orderStatusLabel(t, item.status)}</TableCell>
            <TableCell className="text-right">
              {t("orders.amount", { value: item.totalAmount })}
            </TableCell>
            <TableCell>
              <Link
                to="/orders/$orderId"
                params={{ orderId: item.orderId }}
                className="underline-offset-4 hover:underline"
              >
                {t("orders.list.showDetail", { code: item.customerOrderCode })}
              </Link>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
