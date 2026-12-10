import { toast } from "@frontend/ui/toast";

export const useOrderNotice = (): { notify: (title: string) => void } => ({
  notify: (title: string) => {
    toast.add({ title });
  },
});
