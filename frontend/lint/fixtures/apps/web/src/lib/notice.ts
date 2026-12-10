import { toast } from "@frontend/ui/toast";

export const notifySaved = (title: string): void => {
  toast.add({ title });
};
