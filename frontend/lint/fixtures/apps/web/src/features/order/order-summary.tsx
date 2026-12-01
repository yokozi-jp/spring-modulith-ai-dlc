import type { ReactElement } from "react";

export const OrderSummary = ({ total }: { total: number }): ReactElement => <p>{total}</p>;
