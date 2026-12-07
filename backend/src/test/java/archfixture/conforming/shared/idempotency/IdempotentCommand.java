package archfixture.conforming.shared.idempotency;

/** キーを持つ Command の印。 */
public interface IdempotentCommand {

  /** クライアントが採番したキーを返す。 */
  IdempotencyKey idempotencyKey();
}
