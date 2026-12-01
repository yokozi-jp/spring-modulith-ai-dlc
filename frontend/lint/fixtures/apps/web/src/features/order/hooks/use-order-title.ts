export const useOrderTitle = (title: string | undefined): void => {
  if (title === undefined) {
    return;
  }
  document.title = title;
};
