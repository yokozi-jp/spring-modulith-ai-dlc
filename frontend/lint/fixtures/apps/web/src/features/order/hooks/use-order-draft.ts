import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";

import { orderTotal } from "@/features/order/order-total";

export const useOrderDraft = (): {
  total: number;
  setTotal: Dispatch<SetStateAction<number>>;
  label: () => string;
} => {
  const [total, setTotal] = useState(orderTotal);
  const label = (): string => {
    const unit = total === 1 ? "item" : "items";
    return `${total} ${unit}`;
  };
  return { total, setTotal, label };
};
