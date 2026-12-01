package archfixture.violating.ordering.infrastructure.client;

/**
 * 違反：packagesHoldOnlyTheirRoles（*Client、*Config、*Predicate のどれでもない public の型を infrastructure.client
 * に置く）。
 */
public record PaymentRetrySettings(int maxAttempts) {}
