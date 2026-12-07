package archfixture.conforming.shared.concurrency;

/** 読み込んだときの版を持つ集約ルートの印。フィクスチャなので、規則が見る名前だけを持つ。 */
public interface Versioned {

  /** 読み込んだときの版を返す。 */
  long lockNo();
}
