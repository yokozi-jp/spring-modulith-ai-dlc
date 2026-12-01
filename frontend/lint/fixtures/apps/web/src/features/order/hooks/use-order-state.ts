import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";

export const useOrderState = (): [number, Dispatch<SetStateAction<number>>] => useState(0);
