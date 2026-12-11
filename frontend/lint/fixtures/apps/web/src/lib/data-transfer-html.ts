type GetData = (format: string) => string;

export const readFiles = (event: DragEvent, data: DataTransfer): void => {
  event.dataTransfer?.files;
  data.items[0]?.getAsFile();
  data.getData("text/plain");
  data.setData("text/html", "<p></p>");
  data.types.includes("text/html");
};

export const readHtml = (event: DragEvent, data: DataTransfer): void => {
  event.dataTransfer?.getData("text/html");
  data.getData("Text/HTML");
  data.getData(`text/html`);
  data["getData"]("text/html");
  (data.getData)("text/html");
  (data.getData as GetData)("text/html");
  data.getData!("text/html");
  (data.getData satisfies GetData)("text/html");
  (data?.getData)("text/html");
};

export const readItem = (item: DataTransferItem, read: (value: string) => void): void => {
  item.getAsString(read);
  item["getAsString"](read);
};
