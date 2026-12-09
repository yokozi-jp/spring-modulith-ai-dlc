package com.example.demo.harness.presentation.web;

import com.example.demo.harness.HarnessQueries;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** テナントを選んだ利用者の元帳を返す、テナントの決まっている必要がある業務の API。 */
@RestController
@TestComponent
@RequestMapping(path = LedgerController.PATH, version = "1")
class LedgerController {

  /** 元帳の API のパス。 */
  /* package */ static final String PATH = "/api/v{version}/ledgers";

  /** 元帳を読む。 */
  private final HarnessQueries queries;

  /** 元帳を読む参照のインタフェースを受け取る。 */
  /* package */ LedgerController(final HarnessQueries queries) {
    this.queries = queries;
  }

  /** 元帳の公開IDの一覧を items で包んで返す。 */
  @GetMapping
  /* package */ LedgerListResponse list() {
    return new LedgerListResponse(queries.ledgers());
  }

  /** 元帳の状態を返す。元帳がなければ 404 にする。 */
  @GetMapping("/{ledgerId}")
  /* package */ LedgerResponse get(@PathVariable final UUID ledgerId) {
    return new LedgerResponse(queries.ledgerStatus(ledgerId));
  }

  /**
   * 元帳の一覧。
   *
   * @param items 元帳の公開ID
   */
  /* package */ record LedgerListResponse(List<UUID> items) {}

  /**
   * 元帳。
   *
   * @param status 元帳状態区分
   */
  /* package */ record LedgerResponse(String status) {}
}
