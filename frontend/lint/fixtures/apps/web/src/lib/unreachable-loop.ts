export const firstOf = (items: number[]): number => {
  for (const item of items) {
    return item;
  }
  return 0;
};

export const firstPositive = (items: number[]): number => {
  for (const item of items) {
    if (item > 0) {
      return item;
    }
  }
  return 0;
};
