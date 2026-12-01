package archfixture.violating.ordering.domain.model;

/** 違反：packagesHoldOnlyTheirRoles（設定の名前の *Config を domain.model に置く）。 */
public record ShippingConfig(int freeShippingThreshold) {}
