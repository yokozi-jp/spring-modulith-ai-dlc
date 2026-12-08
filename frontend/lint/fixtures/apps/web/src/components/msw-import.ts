import { render } from "@testing-library/react";
import { http } from "msw";
import { setupServer } from "msw/node";

import { getListTenantMembersMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import { renderPage } from "@/testing/render";

export const testTools = { http, setupServer, getListTenantMembersMockHandler, render, renderPage };
