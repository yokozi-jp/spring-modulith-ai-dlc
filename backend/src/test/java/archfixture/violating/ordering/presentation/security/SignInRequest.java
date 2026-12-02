package archfixture.violating.ordering.presentation.security;

/**
 * 違反：requestsAndResponsesArePresentationWebRecords と packagesHoldOnlyTheirRoles（HTTP の本文の Request を
 * presentation.security に置く）。
 */
public record SignInRequest(String tenantId) {}
