export const parseHtml = (input: string): Document =>
  new DOMParser().parseFromString(input, "text/html");
