export function firstOf(items: number[]) {
  for (const item of items) {
    return item;
  }
  return 0;
}

export function firstPositive(items: number[]) {
  for (const item of items) {
    if (item > 0) {
      return item;
    }
  }
  return 0;
}
