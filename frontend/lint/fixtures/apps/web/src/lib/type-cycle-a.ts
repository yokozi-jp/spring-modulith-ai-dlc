import type { TypeCycleB } from "./type-cycle-b";

export interface TypeCycleA {
  b: TypeCycleB;
}
