import { Link } from "@tanstack/react-router";

import { Button } from "@frontend/ui/button";
import type { ReactElement } from "react";

export const ButtonInLink = ({ label }: { label: string }): ReactElement => {
  return (
    <>
      <Link to="/">
        <Button />
      </Link>
      <a href="/">
        <span>
          <button type="button">{label}</button>
        </span>
      </a>
      <Button render={<Link to="/" />} />
      <Button render={(props) => <Link to="/" {...props} />} />
      <Button
        // 整形で括弧に包まれた複数行の本体も検出する例。
        render={(props) => (
          <Link to="/" {...props}>
            {label}
          </Link>
        )}
      />
      <Button
        render={(props) => {
          // block body の return を検出する例。arrow-body-style にも違反するが、テストは数えない。
          return <a href="/" {...props} />;
        }}
      />
    </>
  );
};
