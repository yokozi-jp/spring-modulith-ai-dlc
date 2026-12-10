import { toast } from "@frontend/ui/toast";

export const notifyFromComponent = (title: string): void => {
  toast.add({ title });
};
