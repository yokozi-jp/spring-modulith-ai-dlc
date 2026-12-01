import type { TypeCycleA } from "./type-cycle-a";

export interface TypeCycleB {
  a: TypeCycleA;
}
