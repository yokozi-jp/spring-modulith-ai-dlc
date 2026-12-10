import React, { memo, useCallback as callback, useMemo } from "react";

export { memo as remember } from "react";

const { useMemo: pulled } = React;

export const Memoized = (): null => {
  useMemo(() => 1, []);
  callback(() => {}, []);
  React.memo(() => null);
  pulled(() => 2, []);
  return null;
};

export const Plain = memo(() => null);
