import { useId } from "react";
import type { ReactElement } from "react";

const local = { useEffect: () => 1 };

export const NoEffects = (): ReactElement => {
  const id = useId();
  return <p id={id}>{local.useEffect()}</p>;
};
