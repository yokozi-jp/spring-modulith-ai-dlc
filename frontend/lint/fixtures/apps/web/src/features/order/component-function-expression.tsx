import type { ReactElement } from "react";
import { memo } from "react";

export const Summary = memo(function Summary(): ReactElement {
  return <p>注文</p>;
});
