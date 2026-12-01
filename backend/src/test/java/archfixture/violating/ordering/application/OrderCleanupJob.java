package archfixture.violating.ordering.application;

import org.springframework.stereotype.Service;

/**
 * 違反：packagesHoldOnlyTheirRoles（application の役割の名前でない Bean を、package-private
 * にして置く。{@code @Component} をメタアノテーションとして持つ {@code @Service} で Bean にする）。
 */
@Service
class OrderCleanupJob {

  /** 掃除した注文の数を返す。 */
  /* package */ int clean() {
    return 0;
  }
}
