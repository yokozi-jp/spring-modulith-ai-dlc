import { useCallback, useMemo } from "react";

export const Upstream = (): string => {
  const doubled = useMemo(() => 2, []);
  const label = useCallback((): string => `${doubled}`, [doubled]);
  return label();
};
