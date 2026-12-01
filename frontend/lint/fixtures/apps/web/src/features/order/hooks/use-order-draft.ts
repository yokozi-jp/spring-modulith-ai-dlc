import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";

import { orderTotal } from "@/features/order/order-total";

export const useOrderDraft = (): [number, Dispatch<SetStateAction<number>>] => {
  const [draft, setDraft] = useState(orderTotal);
  return [draft, setDraft];
};
