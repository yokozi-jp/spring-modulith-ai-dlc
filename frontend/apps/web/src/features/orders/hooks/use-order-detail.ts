import { getFindOrderByIdSuspenseQueryOptions } from "@frontend/api/endpoints/ordering/ordering";
import { getListProductsSuspenseQueryOptions } from "@frontend/api/endpoints/product/product";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Notice } from "@/lib/notice";

import { useOrderLinesEditor } from "./use-order-lines-editor";
import { useOrderStatusActions } from "./use-order-status-actions";

/** 詳細の画面の data と、明細の変更、確定、取消が共有する 1 つの通知。 */
// oxlint-disable-next-line typescript/explicit-function-return-type -- TanStack Form の form は 12 個の型引数を持ち、書き下せないので useAppForm の推論に任せる。
export const useOrderDetail = (orderId: string) => {
  const { t } = useTranslation();
  const { data: order } = useSuspenseQuery(getFindOrderByIdSuspenseQueryOptions(orderId));
  const { data: products } = useSuspenseQuery(getListProductsSuspenseQueryOptions());
  const [notice, setNotice] = useState<Notice>();
  const editor = useOrderLinesEditor(orderId, order.data, setNotice);
  const actions = useOrderStatusActions(orderId, order.data.lockNo, setNotice);
  const pending = editor.isPending || actions.isPending;

  return {
    order: order.data,
    products: products.data.items,
    editor,
    actions,
    notice: pending ? { heading: t("orders.form.submitting") } : notice,
    // lockNo と orderId は契約で必須なので、下書きなら更新の操作を出す。
    editable: order.data.status === "DRAFT",
  };
};
