import type { ReactElement } from "react";

const toneClasses = new Map([["danger-strong", "bg-destructive"]]);

export const DynamicClass = ({ depth, tone, label }: { depth: number; tone: string; label: string }): ReactElement => (
    <>
      <div className={`pl-${depth}`}>{label}</div>
      <div className={`flex bg-${tone}-500`}>{label}</div>
      <div className={`${tone}-500`}>{label}</div>
      <div className={`${tone}${depth}`}>{label}</div>
      <div className={toneClasses.get(`${tone}-strong`)}>{label}</div>
    </>
  );
