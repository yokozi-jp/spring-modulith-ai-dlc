package com.example.demo.payment.infrastructure.persistence;

import static com.example.demo.jooq.payment.Tables.T_PAYMENT;

import com.example.demo.jooq.payment.tables.records.TPaymentRecord;
import com.example.demo.payment.domain.model.ChargeOutcome;
import com.example.demo.payment.domain.model.ChargeOutcome.Declined;
import com.example.demo.payment.domain.model.ChargeOutcome.Failed;
import com.example.demo.payment.domain.model.ChargeOutcome.Paid;
import com.example.demo.payment.domain.model.GatewayPaymentCode;
import com.example.demo.payment.domain.model.Money;
import com.example.demo.payment.domain.model.OrderId;
import com.example.demo.payment.domain.model.Payment;
import com.example.demo.payment.domain.model.PaymentId;
import com.example.demo.payment.domain.model.PaymentRepository;
import com.example.demo.shared.persistence.AggregateTable;
import com.example.demo.shared.persistence.TableWriter;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jooq.DSLContext;
import org.jooq.Record7;
import org.jooq.Records;
import org.jooq.SelectJoinStep;
import org.springframework.stereotype.Repository;

/** 決済記録を jOOQ で保存し、取り出す。 */
@Repository
class JooqPaymentRepository implements PaymentRepository {

  /** 決済記録の集約。ルートは公開 ID で一つに決める。同じ注文の 2 回目の決済記録は、入れずに処理済みとする。 */
  private static final AggregateTable<TPaymentRecord, UUID, Payment> PAYMENT =
      AggregateTable.ofIdempotentOn(
          T_PAYMENT,
          T_PAYMENT.PUBLIC_ID,
          payment -> payment.id().value(),
          T_PAYMENT.PAYMENT_ID,
          List.of(T_PAYMENT.TENANT_PUBLIC_ID, T_PAYMENT.ORDER_PUBLIC_ID));

  /** SQL を組み立てて実行する jOOQ のコンテキスト。 */
  private final DSLContext dsl;

  /** 集約を INSERT する shared の入口。 */
  private final TableWriter tableWriter;

  /** jOOQ のコンテキストと shared の入口を受け取る。 */
  /* package */ JooqPaymentRepository(final DSLContext dsl, final TableWriter tableWriter) {
    this.dsl = dsl;
    this.tableWriter = tableWriter;
  }

  @Override
  public Optional<Payment> findByOrderId(final OrderId orderId) {
    return selectPayments()
        .where(T_PAYMENT.ORDER_PUBLIC_ID.eq(orderId.value()))
        .fetchOptional(Records.mapping(JooqPaymentRepository::restore));
  }

  @Override
  public boolean add(final Payment payment) {
    return tableWriter.insert(
        PAYMENT,
        payment,
        set ->
            set.set(T_PAYMENT.ORDER_PUBLIC_ID, payment.orderId().value())
                .set(T_PAYMENT.CHARGED_AMOUNT_JPY, payment.amount().amount())
                .set(T_PAYMENT.PAYMENT_STATUS_TYP, payment.outcome().kind().name())
                .set(T_PAYMENT.GATEWAY_PAYMENT_CODE, codeValue(payment.outcome()))
                .set(T_PAYMENT.RECORDED_AT, payment.recordedAt()));
  }

  /** 決済記録の列を、restore の引数の型と順に選ぶ。 */
  private SelectJoinStep<
          Record7<PaymentId, OrderId, Money, ChargeOutcome.Kind, String, Instant, Long>>
      selectPayments() {
    return dsl.select(
            T_PAYMENT.PUBLIC_ID.convertFrom(PaymentId::new),
            T_PAYMENT.ORDER_PUBLIC_ID.convertFrom(OrderId::new),
            T_PAYMENT.CHARGED_AMOUNT_JPY.convertFrom(Money::new),
            T_PAYMENT.PAYMENT_STATUS_TYP.convertFrom(ChargeOutcome.Kind::valueOf),
            T_PAYMENT.GATEWAY_PAYMENT_CODE,
            T_PAYMENT.RECORDED_AT,
            T_PAYMENT.LOCK_NO)
        .from(T_PAYMENT);
  }

  /**
   * 列の値から決済記録を復元する。契約の不備（`FAILED`）の行の識別子は空文字で、復元では使わない。受付と拒否の行の識別子が空なら `GatewayPaymentCode` が拒む。
   */
  private static Payment restore(
      final PaymentId id,
      final OrderId orderId,
      final Money amount,
      final ChargeOutcome.Kind kind,
      final String gatewayPaymentCode,
      final Instant recordedAt,
      final long lockNo) {
    final ChargeOutcome outcome =
        switch (kind) {
          case PAID -> ChargeOutcome.paid(new GatewayPaymentCode(gatewayPaymentCode));
          case DECLINED -> ChargeOutcome.declined(new GatewayPaymentCode(gatewayPaymentCode));
          case FAILED -> ChargeOutcome.failed();
        };
    return Payment.restore(id, orderId, amount, outcome, recordedAt, lockNo);
  }

  /** 決済代行の識別子を書く。識別子のない契約の不備は空文字にする（docs/database/postgresql-data-types.md の「文字列の既定値」）。 */
  private static String codeValue(final ChargeOutcome outcome) {
    return switch (outcome) {
      case Paid(GatewayPaymentCode code) -> code.value();
      case Declined(GatewayPaymentCode code) -> code.value();
      case Failed() -> "";
    };
  }
}
