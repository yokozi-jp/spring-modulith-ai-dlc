package archfixture.violating.ordering.application;

import archfixture.violating.ordering.domain.model.ShipmentState;
import java.util.List;

/**
 * 違反：stateKindIsCalledOnlyByRepositoriesAndQueryServices（CommandHandler が状態の種類で分岐する）。
 *
 * <p>sealed interface の {@code kind()}、record の {@code kind()}、メソッド参照の {@code kind} を、メソッドごとに 1
 * つずつ使う。
 */
public class DispatchOrderCommandHandler {

  /** 違反：sealed interface の kind() で出荷済みかを判定する。 */
  /* package */ boolean isShipped(final ShipmentState state) {
    return state.kind() == ShipmentState.Kind.SHIPPED;
  }

  /** 違反：record の kind() で出荷待ちかを判定する。 */
  /* package */ boolean isPending(final ShipmentState.Pending state) {
    return state.kind() == ShipmentState.Kind.PENDING;
  }

  /** 違反：kind のメソッド参照で状態の種類を集める。 */
  /* package */ List<ShipmentState.Kind> kinds(final List<ShipmentState> states) {
    return states.stream().map(ShipmentState::kind).toList();
  }
}
