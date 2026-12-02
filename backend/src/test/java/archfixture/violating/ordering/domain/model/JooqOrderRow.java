package archfixture.violating.ordering.domain.model;

/** 違反：packagesHoldOnlyTheirRoles（jOOQ の実装の名前の Jooq* を domain.model に置く）。 */
public record JooqOrderRow(String orderId) {}
