package archfixture.conforming.ordering.domain.model;

/** 外部の決済システム。 */
public interface PaymentGateway {

  /** 注文の代金を請求する。 */
  PaymentId charge(OrderId orderId);
}
