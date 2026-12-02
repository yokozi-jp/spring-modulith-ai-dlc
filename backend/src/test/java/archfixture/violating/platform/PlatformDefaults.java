package archfixture.violating.platform;

/** 違反：classesResideInKnownPackages（package-info だけを置く platform のルートに型を置く）。 */
final class PlatformDefaults {

  private PlatformDefaults() {}

  /** 既定のロケールのタグを返す。 */
  /* package */ static String localeTag() {
    return "ja-JP";
  }
}
