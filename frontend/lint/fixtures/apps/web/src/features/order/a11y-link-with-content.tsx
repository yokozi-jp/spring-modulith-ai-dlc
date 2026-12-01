import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";

export const A11yLinkWithContent = ({ label }: { label: string }): ReactElement => (
  <Link to="/orders">{label}</Link>
);
