package archfixture.violating.ordering.domain.model;

/** 違反：domainModelHasNoStateEnums（配送の状態を、名前が Status で終わる enum で持つ）。 */
public enum DeliveryStatus {
  /** 配送待ち。 */
  PENDING,
  /** 配送済み。 */
  DELIVERED;

  /** 違反：domainModelHasNoStateEnums（入れ子でも、名前が State で終わる enum で状態を持つ）。 */
  public enum LabelState {
    /** 未印刷。 */
    UNPRINTED,
    /** 印刷済み。 */
    PRINTED
  }
}
