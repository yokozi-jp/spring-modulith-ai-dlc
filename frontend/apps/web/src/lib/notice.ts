import { ApiProblemError, isIdempotencyKeyInProgress } from "@frontend/api/api-error";
import { isLeavingOnUnauthorized } from "@frontend/api/unauthorized-redirect";
import { toast } from "@frontend/ui/toast";
import type { TFunction } from "i18next";

/** 操作の失敗の通知。heading は見出し、description は説明の段落。 */
export interface Notice {
  heading: string;
  description?: string;
}

/**
 * 操作ごとの失敗の説明。
 * conflict は省略できない。409 を返さない操作と、409 を呼び出し側で先に扱う場合だけ、明示して undefined を渡す。
 * 404 を操作の失敗として扱う画面だけ、notFound を渡す。
 */
interface FailureDescriptions {
  conflict: string | undefined;
  unprocessable: string;
  notFound?: string;
}

/** 操作の成功を通知する。Base UI の既定の時間で閉じる（ADR-154）。 */
const notifySuccess = (heading: string): void => {
  toast.add({ title: heading, type: "success" });
};

/** backend の title を見出しに、操作ごとの catalog の文を説明にする（docs/frontend/update-conflicts.md）。 */
const problemNotice = (t: TFunction, error: unknown, description: string): Notice => {
  const title = error instanceof ApiProblemError ? error.problem?.title : undefined;
  return { heading: title ?? t("notice.generalTitle"), description };
};

const problemStatus = (error: unknown): number | undefined =>
  error instanceof ApiProblemError ? error.status : undefined;

/**
 * 404 と 409 と 422 は操作ごとの説明を、それ以外は一般の失敗を通知にする。
 * 同じ Idempotency-Key の処理中の 409 は、自動の再試行を使い切った後に届くので、操作によらない説明にする（ADR-126）。
 * 入力検証の 400 は扱わないので、form のある画面では、入力欄の誤りに振り分ける feature の関数を使う。
 */
export const failureNotice = (
  t: TFunction,
  error: unknown,
  descriptions: FailureDescriptions,
): Notice => {
  if (isIdempotencyKeyInProgress(error)) {
    return problemNotice(t, error, t("notice.inProgress"));
  }
  const status = problemStatus(error);
  if (status === 404 && descriptions.notFound !== undefined) {
    return problemNotice(t, error, descriptions.notFound);
  }
  if (status === 409 && descriptions.conflict !== undefined) {
    return problemNotice(t, error, descriptions.conflict);
  }
  if (status === 422) {
    return problemNotice(t, error, descriptions.unprocessable);
  }
  // error.message と detail は内部情報を含みうるため出さない。
  return {
    heading: t("notice.generalTitle"),
    description: t("notice.generalFailure"),
  };
};

/**
 * 操作の失敗を通知する。読む前に消えないよう自動では閉じず、読み上げを割り込ませる（ADR-154）。
 * 401 の遷移は新しい文書が届くまで今の画面を描画し続けるので、遷移の間は通知せずに待つ。
 */
const notifyFailure = (t: TFunction, error: unknown, descriptions: FailureDescriptions): void => {
  if (isLeavingOnUnauthorized(error)) {
    return;
  }
  const { heading, description } = failureNotice(t, error, descriptions);
  toast.add({ title: heading, description, type: "error", timeout: 0, priority: "high" });
};

/**
 * mutate に渡す callback を作り、成功と失敗を通知する。成功を通知しない操作は success を省く。
 * 400 を入力欄の誤りに振り分けるなど、失敗を自分で扱う操作が出たら、notifySuccess と notifyFailure を export して使う。
 */
export const noticeCallbacks = (
  t: TFunction,
  { success, ...descriptions }: FailureDescriptions & { success?: string },
): { onSuccess: () => void; onError: (error: unknown) => void } => ({
  onSuccess: () => {
    if (success !== undefined) {
      notifySuccess(success);
    }
  },
  onError: (error: unknown) => {
    notifyFailure(t, error, descriptions);
  },
});
