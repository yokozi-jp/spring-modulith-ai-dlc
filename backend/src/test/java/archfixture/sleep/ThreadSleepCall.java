package archfixture.sleep;

/** {@code Thread.sleep} を直接呼ぶ。 */
public final class ThreadSleepCall {

  /** {@code Thread.sleep} を呼ぶ。 */
  public void call() throws InterruptedException {
    Thread.sleep(1L);
  }
}
