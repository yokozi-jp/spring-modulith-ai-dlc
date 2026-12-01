import { Link } from "@tanstack/react-router";

import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";

export const A11yEmptyLinkButton = (): ReactElement => (
    <>
      <Link to="/orders" />
      <Button />
    </>
  );
