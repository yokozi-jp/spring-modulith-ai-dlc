import { useState } from "react";

import { orderTotal } from "@/features/order/order-total";

export function useOrderDraft() {
  const [total, setTotal] = useState(orderTotal);
  function isEmpty() {
    return total === 0;
  }
  return { total, setTotal, isEmpty };
}
