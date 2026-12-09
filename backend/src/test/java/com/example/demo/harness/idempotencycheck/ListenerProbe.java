package com.example.demo.harness.idempotencycheck;

import com.example.demo.testkit.idempotency.ListenerExample;
import com.example.demo.testkit.idempotency.ListenerId;

/**
 * 自己検査のリスナーで、自分の入力例を兼ねるもの。リスナーの ID は、そのクラスのただ 1 つの {@code @ApplicationModuleListener} のメソッドから作る。
 */
/* package */ interface ListenerProbe extends ListenerExample {

  @Override
  default ListenerId listener() {
    return ListenerId.forListener(getClass());
  }
}
