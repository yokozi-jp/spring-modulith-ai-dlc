package archfixture.violating.platform.observability;

/** 違反：packagesHoldOnlyTheirRoles（platform の役割の名前でない public の型を platform.observability に置く）。 */
public final class TraceAttributes {

  private TraceAttributes() {}

  /** テナントの ID を載せる span の属性の名前を返す。 */
  public static String tenantId() {
    return "tenant.id";
  }
}
