#!/usr/bin/env python3
"""ZAP の openapi job が、契約の operation の数だけ取り込んだことを plan で確かめる形にそろえる（docs/adr/ADR-056）。

使い方:
  check.py count [契約]       契約の operation の数を出す（task dast-run が plan の PLACEHOLDER に入れる）
  check.py plans [plan ...]   plan の openapi job が、取り込んだ数 == PLACEHOLDER の test を持つか確かめる
"""

import sys
from pathlib import Path

import yaml

PLACEHOLDER = "OPENAPI_OPERATIONS"
STATISTIC = "openapi.urls.added"
# ZAP の RequestMethod は trace を持たないので、数えない（数えると取り込んだ数が必ず 1 つ足りなくなる）。
HTTP_METHODS = {"get", "put", "post", "delete", "options", "head", "patch"}
DEFAULT_PLANS = ["docker/zap/passive.yaml", "docker/zap/active.yaml"]


def load(path):
    try:
        return yaml.safe_load(path.read_text(encoding="utf-8"))
    except OSError as error:
        raise SystemExit(f"{path}: 読めません（{error.strerror}）。")


def operation_count(path):
    doc = load(path)
    paths = doc.get("paths") if isinstance(doc, dict) else None
    if not isinstance(paths, dict) or not paths:
        raise SystemExit(f"{path}: トップレベルの paths が読めません。契約の YAML を確かめてください。")
    count = sum(
        1 for item in paths.values() if isinstance(item, dict) for method in item if method in HTTP_METHODS
    )
    if count == 0:
        raise SystemExit(f"{path}: operation が 1 つもありません。契約の paths を読めていません。")
    return count


def plan_error(path):
    doc = load(path)
    jobs = [j for j in (doc.get("jobs") or []) if isinstance(j, dict) and j.get("type") == "openapi"] if isinstance(doc, dict) else []
    if len(jobs) != 1:
        return f"{path}: type: openapi の job が {len(jobs)} 個あります。1 個にしてください。"
    tests = [t for t in jobs[0].get("tests") or [] if isinstance(t, dict) and t.get("statistic") == STATISTIC]
    if len(tests) != 1:
        return f"{path}: openapi job に statistic: {STATISTIC} の test が {len(tests)} 個あります。1 個にしてください。"
    test = tests[0]
    if (
        test.get("type") != "stats"
        or test.get("operator") != "=="
        or test.get("value") != PLACEHOLDER
        or test.get("onFail") != "error"
    ):
        return (
            f"{path}: {STATISTIC} の test は type: stats、operator: \"==\"、value: {PLACEHOLDER}、onFail: error にしてください。"
            f"{PLACEHOLDER} は task dast-run が契約の operation の数へ置き換えます。"
        )
    return None


def main():
    mode, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 1 else ("", [])
    if mode == "count":
        print(operation_count(Path(args[0] if args else "openapi/openapi.yaml")))
    elif mode == "plans":
        plans = [Path(p) for p in args or DEFAULT_PLANS]
        errors = [e for e in map(plan_error, plans) if e]
        for error in errors:
            print(error, file=sys.stderr)
        if errors:
            raise SystemExit(1)
        print(f"plan {len(plans)} 件の openapi job は、取り込んだ数を契約の operation の数と比べます。")
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
