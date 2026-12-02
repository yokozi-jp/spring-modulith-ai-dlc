import { test as setup } from "../support/fixtures";
import { resetPaymentGatewayStubs } from "../support/payment-gateway";

setup("決済代行の WireMock を共有のスタブだけに戻す", async ({ request }) => {
  await resetPaymentGatewayStubs(request);
});
