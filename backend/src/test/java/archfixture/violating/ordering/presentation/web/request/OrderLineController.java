package archfixture.violating.ordering.presentation.web.request;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 違反：controllersResideInPresentationWeb と packagesHoldOnlyTheirRoles（Controller を presentation.web
 * ではなく presentation.web.request に置く）。
 */
@RestController
public class OrderLineController {

  /** 注文の明細の状態を返す。 */
  @GetMapping("/order-lines/health")
  public String health() {
    return "ok";
  }
}
