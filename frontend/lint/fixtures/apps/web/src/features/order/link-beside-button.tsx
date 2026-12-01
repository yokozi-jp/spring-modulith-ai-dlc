import { Link } from "@tanstack/react-router";

import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";

export const LinkBesideButton = ({ label }: { label: string }): ReactElement => (
    <>
      <Link to="/">{label}</Link>
      <Button render={<span />}>{label}</Button>
    </>
  );
