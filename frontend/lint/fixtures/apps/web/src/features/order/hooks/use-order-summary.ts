export const useOrderSummary = (total: number): { total: number; isEmpty: boolean } => ({
  total,
  isEmpty: total === 0,
});
