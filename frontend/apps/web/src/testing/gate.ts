/** release を呼ぶまで解決しない promise を作る。待つ上限を持たず、MSW の handler や loader をテストが解放するまで止める。 */
export const createGate = (): { promise: Promise<void>; release: () => void } => {
  // oxlint-disable-next-line eslint/init-declarations -- Promise の executor が同期に代入する。
  let release!: () => void;
  // oxlint-disable-next-line promise/avoid-new -- Promise.withResolvers は tsconfig の lib（ES2023）にない。
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};
