const create = (): (() => number) => () => 1;

export const useMade = create();

export const user = (): string => "user";
