package com.example.demo.architecture;

import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

/** {@code backend/config/pmd} の ruleset で {@code name} を持つカスタム規則を、規則と docs を確かめるテストで共有する。 */
final class PmdCustomRules {

  /** カスタム規則を持つ PMD の ruleset。リポジトリのルートからのパス。 */
  /* package */ static final List<String> RULESETS =
      List.of("backend/config/pmd/ruleset.xml", "backend/config/pmd/test-ruleset.xml");

  private PmdCustomRules() {}

  /**
   * ruleset の、{@code name} を持つカスタム規則を、書いた順に返す。{@code ref} だけの規則は PMD の標準の規則なので除く。
   *
   * @throws IllegalStateException ruleset を読めないか、カスタム規則がない場合
   */
  /* package */ static List<CustomRule> rules(final Path ruleset) {
    final List<CustomRule> rules = new ArrayList<>();
    try {
      final DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
      factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
      final NodeList elements =
          factory.newDocumentBuilder().parse(ruleset.toFile()).getElementsByTagName("rule");
      for (int i = 0; i < elements.getLength(); i++) {
        final Element rule = (Element) elements.item(i);
        if (rule.hasAttribute("name")) {
          rules.add(new CustomRule(rule.getAttribute("name"), rule.getAttribute("message")));
        }
      }
    } catch (ParserConfigurationException | SAXException | IOException exception) {
      throw new IllegalStateException("PMD のカスタム規則を読めない: " + ruleset, exception);
    }
    if (rules.isEmpty()) {
      throw new IllegalStateException("PMD のカスタム規則を読めない: " + ruleset);
    }
    return rules;
  }

  /**
   * PMD のカスタム規則。
   *
   * @param name 規則の名前
   * @param message 違反の文。message 属性のない規則は空文字
   */
  /* package */ record CustomRule(String name, String message) {}
}
