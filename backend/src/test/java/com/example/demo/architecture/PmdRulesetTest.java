package com.example.demo.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import net.sourceforge.pmd.lang.rule.Rule;
import net.sourceforge.pmd.lang.rule.RuleSetLoader;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * pmdTest の {@code config/pmd/test-ruleset.xml} が、{@code config/pmd/ruleset.xml} を読み込めることを確かめる。
 *
 * <p>Gradle の PMD は、ruleset の ref を解決できないと「Cannot load ruleset」を出すだけで、違反を報告せずに成功する。test-ruleset.xml
 * は ruleset.xml を ref で読むため、ref を壊すとテストのコードに PMD が当たらなくなる。Gradle はテストを backend で実行する。
 */
class PmdRulesetTest {

  @Test
  @DisplayName("test-ruleset.xml は、ruleset.xml のカスタム規則をすべて読み込む")
  void testRulesetLoadsMainRuleset() {
    assertThat(
            new RuleSetLoader()
                .loadFromResource("config/pmd/test-ruleset.xml").getRules().stream()
                    .map(Rule::getName))
        .as("test-ruleset.xml の <rule ref=\"ruleset.xml\"> が ruleset.xml を読み込んでいない")
        .containsAll(
            PmdCustomRules.rules(Path.of("config/pmd/ruleset.xml")).stream()
                .map(PmdCustomRules.CustomRule::name)
                .toList());
  }
}
