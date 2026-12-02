package com.example.demo.architecture;

import java.util.List;
import net.sourceforge.pmd.lang.rule.Rule;
import net.sourceforge.pmd.test.PmdRuleTst;

/**
 * PMD の規則 {@code NoNullableFieldInDomainModel} が、{@code domain.model} のフィールドと record の component の
 * {@code @Nullable} だけを報告することを確かめる。
 *
 * <p>規則はビルドが使う {@code config/pmd/ruleset.xml} から読む。Gradle はテストを backend で実行する。場合と期待する違反の数は {@code
 * xml/NoNullableFieldInDomainModel.xml} に書く。
 */
// テストは、PmdRuleTst が継承させる @TestFactory が XML の場合ごとに作るため、このクラスはテストのメソッドを持たない。
@SuppressWarnings("PMD.TestClassWithoutTestCases")
class NoNullableFieldInDomainModelTest extends PmdRuleTst {

  @Override
  protected List<Rule> getRules() {
    return List.of(findRule("config/pmd/ruleset.xml", "NoNullableFieldInDomainModel"));
  }
}
