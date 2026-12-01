package archfixture.violating.ordering.application;

import org.springframework.stereotype.Component;

/** 違反：packagesHoldOnlyTheirRoles（application の役割の名前でない Bean を、package-private にして置く）。 */
@Component
class OrderCleanupJob {

  /** 掃除した注文の数を返す。 */
  /* package */ int clean() {
    return 0;
  }
}
