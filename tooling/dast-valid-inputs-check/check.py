#!/usr/bin/env python3
"""契約の path 変数が、ZAP の valid-inputs.js の ID_SOURCES に載っているか確かめる（docs/adr/ADR-056）。
載っていない変数は、変数名の文字列のまま送られ、ID の型の変換で 400 か 404 になり、業務の規則に届かない。

使い方: check.py [契約] [valid-inputs.js] [excluded.tsv]
"""

import re
import sys
from pathlib import Path

import yaml

PATH_VARIABLE = re.compile(r"\{([^}]+)\}")
ID_SOURCES_BLOCK = re.compile(r"^var ID_SOURCES = \{\n(.*?)^\};", re.M | re.S)
# ponytail: ID_SOURCES のキーは 2 字下げの `名前: {` で拾う。ブロックコメントの中のキーも数える。JS を実行して読む案は、Node と Java.type の代用が要るので採らなかった。
ID_SOURCES_KEY = re.compile(r"^  ([A-Za-z_]\w*): \{", re.M)


def contract_variables(path):
    doc = yaml.safe_load(path.read_text(encoding="utf-8"))
    paths = doc.get("paths") if isinstance(doc, dict) else None
    if not isinstance(paths, dict):
        raise SystemExit(f"{path}: トップレベルの paths が読めません。契約の YAML を確かめてください。")
    return {name for template in paths for name in PATH_VARIABLE.findall(template)}


def id_source_names(path):
    block = ID_SOURCES_BLOCK.search(path.read_text(encoding="utf-8"))
    if block is None:
        raise SystemExit(f"{path}: var ID_SOURCES = {{ ... }}; が見つかりません。")
    return set(ID_SOURCES_KEY.findall(block.group(1)))


def read_excluded(path):
    excluded = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        name, _, reason = line.partition("\t")
        if not reason.strip():
            raise SystemExit(f"{path}: 理由のない行があります: {line!r}")
        excluded[name] = reason
    return excluded


def main():
    here = Path(__file__).parent
    contract = Path(sys.argv[1] if len(sys.argv) > 1 else "openapi/openapi.yaml")
    script = Path(sys.argv[2] if len(sys.argv) > 2 else "docker/zap/scripts/httpsender/valid-inputs.js")
    excluded_path = Path(sys.argv[3]) if len(sys.argv) > 3 else here / "excluded.tsv"
    excluded = read_excluded(excluded_path)
    variables = contract_variables(contract)
    if not variables:
        raise SystemExit(f"{contract}: path 変数が 1 つもありません。契約の paths を読めていません。")
    sources = id_source_names(script)
    errors = [
        f"契約の path 変数 {name} が {script} の ID_SOURCES にありません。"
        f"ID_SOURCES に {name} の一覧の API と ID の選び方を足してください。"
        f"一覧の API が無い変数は {excluded_path} に理由つきで足します。"
        for name in sorted(variables - sources - excluded.keys())
    ]
    for name in sorted(excluded):
        if name not in variables:
            errors.append(f"除外の {name} は契約の path 変数にありません。{excluded_path} から消してください。")
        elif name in sources:
            errors.append(f"除外の {name} は ID_SOURCES にあります。{excluded_path} から消してください。")
    for error in errors:
        print(error, file=sys.stderr)
    if errors:
        raise SystemExit(1)
    print(f"契約の path 変数 {len(variables)} 件は、ID_SOURCES か除外の一覧にあります。")


if __name__ == "__main__":
    main()
