import { useState } from "react";

export function useOrderState() {
  return useState(0);
}
