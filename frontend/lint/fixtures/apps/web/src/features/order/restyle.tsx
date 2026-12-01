import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";

export const RestyledButton = (): ReactElement => (
    <>
      <Button className="p-4">Save</Button>
      <Button className="mt-2">Cancel</Button>
    </>
  );
