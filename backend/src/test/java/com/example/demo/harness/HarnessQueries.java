package com.example.demo.harness;

import com.example.demo.shared.failure.NotFoundException;
import java.util.List;
import java.util.UUID;

/** 選んだテナントの元帳を読む、harness の参照のインタフェース。 */
public interface HarnessQueries {

  /** 元帳の公開IDを、公開IDの順に返す。 */
  List<UUID> ledgers();

  /**
   * 元帳の状態区分を返す。
   *
   * @throws NotFoundException 元帳がない場合
   */
  String ledgerStatus(UUID ledgerId);
}
