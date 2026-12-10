import { toast } from "@frontend/ui/toast";
import type { Faro } from "@grafana/faro-web-sdk";

export type NoticeTelemetry = Faro;

export const notifySaved = (title: string): void => {
  toast.add({ title });
};

export { toast };
