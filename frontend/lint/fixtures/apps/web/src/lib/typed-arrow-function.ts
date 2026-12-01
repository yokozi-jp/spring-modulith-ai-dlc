type Formatter = (value: number) => string;

export const format: Formatter = (value) => value.toFixed(2);

export const formatAll = (values: readonly number[]): string[] =>
  values.map((value) => format(value));
