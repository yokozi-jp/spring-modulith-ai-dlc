package archfixture.conforming.platform.error;

import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 規約どおり：/error へ転送された失敗を Problem Details で返す Controller を、名前を限らない platform.error に置く。 */
@RestController
public class ApiErrorController {

  /** 転送された失敗を 500 の Problem Details で返す。 */
  @RequestMapping("/error")
  public ResponseEntity<ProblemDetail> error() {
    return ResponseEntity.internalServerError()
        .body(ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR));
  }
}
