export function useOrderTitle(title: string | undefined) {
  if (title === undefined) {
    return;
  }
  document.title = title;
}
