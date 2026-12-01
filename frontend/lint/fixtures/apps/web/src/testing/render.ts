import type { RenderResult } from "@testing-library/react";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

export const renderPage = (ui: ReactElement): RenderResult => render(ui);
