package archfixture.violating.ordering.presentation.web;

/**
 * 違反：requestsAndResponsesArePresentationWebRecords と packagesHoldOnlyTheirRoles（Response を
 * presentation.web.response ではなく presentation.web に置く）。
 */
public record OrderSummaryResponse(String orderId) {}
