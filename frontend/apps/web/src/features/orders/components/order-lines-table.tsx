import type { OrderLineResponse, ProductSummaryResponse } from "@frontend/api/models";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@frontend/ui/table";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

/** 詳細の明細。常に最新の query の data から描く。商品名が引けなければ productId をそのまま出す。 */
export const OrderLinesTable = ({
  lines,
  products,
}: {
  lines: readonly OrderLineResponse[];
  products: readonly ProductSummaryResponse[];
}): ReactElement => {
  const { t } = useTranslation();
  const names = new Map(products.map((product) => [product.productId, product.productName]));

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t("orders.fields.lineNumber")}</TableHead>
          <TableHead scope="col">{t("orders.fields.product")}</TableHead>
          <TableHead scope="col" className="text-right">
            {t("orders.fields.quantity")}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {t("orders.fields.unitPrice")}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {t("orders.fields.amount")}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => (
          <TableRow key={line.lineNumber}>
            <TableCell>{line.lineNumber}</TableCell>
            <TableCell className="wrap-anywhere whitespace-normal">
              {names.get(line.productId) ?? line.productId}
            </TableCell>
            <TableCell className="text-right">
              {t("orders.quantity", { value: line.quantity })}
            </TableCell>
            <TableCell className="text-right">
              {t("orders.amount", { value: line.unitPrice })}
            </TableCell>
            <TableCell className="text-right">
              {t("orders.amount", { value: line.amount })}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
