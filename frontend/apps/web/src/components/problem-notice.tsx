import { Alert, AlertDescription, AlertTitle } from "@frontend/ui/alert";
import type { ReactElement } from "react";

import type { Notice } from "@/lib/notice";

/**
 * 常に描画する live region。通知が出たときに読み上げるには、領域が先に DOM にある必要があるため、output は空でも残す。
 * Alert は自分で role="alert" を持つので、output の中では role="none" にして二重に読み上げさせない。
 */
export const ProblemNotice = ({ notice }: { notice: Notice | undefined }): ReactElement => (
  <output className="block">
    {notice === undefined ? undefined : (
      <Alert role="none">
        <AlertTitle>{notice.heading}</AlertTitle>
        {notice.description === undefined ? undefined : (
          <AlertDescription>{notice.description}</AlertDescription>
        )}
        {notice.details?.map((detail) => (
          <AlertDescription key={detail}>{detail}</AlertDescription>
        ))}
      </Alert>
    )}
  </output>
);
