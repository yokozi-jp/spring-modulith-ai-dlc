import { useListPayments } from "@frontend/api/endpoints/payment/payment";
import type { PaymentSummaryResponse } from "@frontend/api/models";
import { Button } from "@frontend/ui/button";
import type { TFunction } from "i18next";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

// 確定の後、Listener が決済記録を作るまで読み直す間隔と期間。
// 期間に上限を置くのは、再投入を待つ注文で読み直しを続けないためである。決済代行の最悪の時間（3 秒）より十分長くする。
const PAYMENT_POLL_INTERVAL_MS = 1000;
const PAYMENT_POLL_WINDOW_MS = 15_000;

// 決済記録の結果（ADR-072）。拒否と契約の不備は再投入を待たないため、処理中の文言と分ける。
// 知らない状態は決済済みと見なさず、不明として出す。
const resultMessage = (t: TFunction, payment: PaymentSummaryResponse): string => {
  if (payment.status === "PAID") {
    return t("orders.payment.paid");
  }
  if (payment.status === "DECLINED") {
    return t("orders.payment.declined");
  }
  if (payment.status === "FAILED") {
    return t("orders.payment.failed");
  }
  return t("orders.payment.unknown");
};

const paymentMessage = (
  t: TFunction,
  state: {
    isPending: boolean;
    isError: boolean;
    payment: PaymentSummaryResponse | undefined;
    orderStatus: string | undefined;
    awaiting: boolean;
  },
): string => {
  if (state.isPending) {
    return t("orders.payment.loading");
  }
  if (state.isError) {
    return t("orders.payment.loadFailed");
  }
  if (state.payment !== undefined) {
    return resultMessage(t, state.payment);
  }
  if (state.awaiting) {
    return t("orders.payment.processing");
  }
  return state.orderStatus === "CONFIRMED"
    ? t("orders.payment.notYet")
    : t("orders.payment.notApplicable");
};

// 金額と時刻は live region の外に置き、読み上げは状態の文言の変化で伝える。
// 時刻は請求の結果を記録した時刻で、意味は状態の文言が決める。
const paymentDetails = (
  t: TFunction,
  language: string,
  payment: PaymentSummaryResponse,
): ReactElement => (
  <dl className="grid max-w-md grid-cols-2 gap-x-4 gap-y-2">
    <dt className="text-muted-foreground">{t("orders.payment.chargedAmount")}</dt>
    <dd>{t("orders.amount", { value: payment.amount })}</dd>
    <dt className="text-muted-foreground">{t("orders.payment.recordedAt")}</dt>
    <dd>
      {/* タイムゾーンは指定せず、ブラウザの既定で表示する（ADR-047）。 */}
      <time dateTime={payment.recordedAt}>
        {Temporal.Instant.from(payment.recordedAt).toLocaleString(language, {
          dateStyle: "medium",
          timeStyle: "medium",
        })}
      </time>
    </dd>
  </dl>
);

// 注文の詳細とは別に決済の参照を suspense なしで読み、失敗しても注文の表示と操作を残す。
// 確定した注文に決済記録がない間は、mount から上限の期間だけ読み直す。期間の起点は、親が key で作り直すか、ボタンで戻す。
export const PaymentStatus = ({
  orderId,
  orderStatus,
}: {
  orderId: string;
  orderStatus: string | undefined;
}): ReactElement => {
  const { t, i18n } = useTranslation();
  const [pollingSince, setPollingSince] = useState(() => Date.now());
  const awaitingResult = (items: readonly PaymentSummaryResponse[], updatedAt: number): boolean =>
    orderStatus === "CONFIRMED" &&
    items.length === 0 &&
    updatedAt - pollingSince < PAYMENT_POLL_WINDOW_MS;
  // 再試行しない。mutation の後の全 query の無効化はこの query の再取得も待つため、
  // 5xx の再試行の待ちの間、確定や明細の変更が「送信しています」のまま残る。
  // 失敗したら読み直しをやめ、ボタンで読み直させる。
  const { data, dataUpdatedAt, isPending, isError, refetch } = useListPayments(
    { orderId },
    {
      query: {
        retry: false,
        refetchInterval: (query) =>
          query.state.status === "success" &&
          query.state.data !== undefined &&
          awaitingResult(query.state.data.data.items, query.state.dataUpdatedAt)
            ? PAYMENT_POLL_INTERVAL_MS
            : false,
      },
    },
  );
  const items = data?.data.items ?? [];
  const [payment] = items;
  const awaiting = !isError && awaitingResult(items, dataUpdatedAt);
  const reloadable =
    isError || (!isPending && orderStatus === "CONFIRMED" && payment === undefined && !awaiting);

  return (
    <section aria-labelledby="payment-heading" className="flex flex-col gap-2">
      <h2 id="payment-heading" className="text-xl font-semibold">
        {t("orders.payment.heading")}
      </h2>
      {/* 最初の描画から置く live region。状態の文言だけを入れ、変わったら読み上げる。 */}
      <output className="block">
        {paymentMessage(t, { isPending, isError, payment, orderStatus, awaiting })}
      </output>
      {payment === undefined ? undefined : paymentDetails(t, i18n.language, payment)}
      {reloadable ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => {
            // 読み直しの期間を始め直し、記録ができるまで再び読み直す。
            setPollingSince(Date.now());
            void refetch();
          }}
        >
          {t("orders.payment.reload")}
        </Button>
      ) : undefined}
    </section>
  );
};
