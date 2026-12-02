package archfixture.violating.ordering.presentation.web.response;

/** 違反：packagesHoldOnlyTheirRoles（Response と命名しない応答の型を presentation.web.response に置く）。 */
public record OrderLineView(String productId, int quantity) {}
