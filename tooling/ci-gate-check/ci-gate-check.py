#!/usr/bin/env python3
"""ci.yml の集約ジョブが、pull_request で動く検査を取りこぼしていないか確かめる（docs/adr/ADR-087）。
あわせて、workflow の paths 条件の食い違いと、mise を使わない道具の入れ方を止める（docs/adr/ADR-090）。
job が呼ぶ task（呼び先を含む）を定義した Taskfile のファイルが、workflow の paths と、その job を絞る changed.sh の引数に無いことも止める（docs/adr/ADR-150）。

使い方: ci-gate-check.py [workflows のディレクトリ] [excluded.tsv] [ルートの Taskfile.yml]
"""

import fnmatch
import re
import shlex
import sys
from pathlib import Path

import yaml

GATE_JOB = "gate"
GATE_NAME = "CI gate"
USES_LOCAL = re.compile(r"^\./\.github/workflows/([^/@]+\.ya?ml)$")
SETUP_MISE = "./.github/actions/setup-mise"
# setup-mise が入れる道具の版と入れ方を決めるファイル。setup-mise を使う workflow は、これらの変更でも走らせる。
TOOLCHAIN = {"mise.toml", "mise.lock", ".github/actions/setup-mise/**"}
# Draft、release-please の PR、Kiro CLI の版を上げる Renovate の PR で動かさず、Ready for review で動かす workflow。全 job にこの if を付ける（docs/adr/ADR-143）。
# push、schedule、workflow_dispatch では draft が null なので、!= true は真になり動く。
# この if を持つ job に needs する job は、if を持たなくてよい（needs 先が skip されると、暗黙の success() で skip される）。
DRAFT_SKIP = {"e2e.yml", "mutation-test.yml", "codeql.yml"}
DRAFT_SKIP_IF = "github.event.pull_request.draft != true && !startsWith(github.head_ref, 'release-please--') && !startsWith(github.head_ref, 'renovate/kiro-cli-')"
# 行頭か ; & | ( の直後の task <名前>。-x のようなフラグと VAR=値 は名前ではない。echo の文字列の中の task は呼び出しではない。
TASK_CALL = re.compile(
    r"(?:^|[;&|(])\s*(?:(?:then|do|else|if|!)\s+)?(?:[A-Za-z_]\w*=\S+\s+)*task(?:\s+(?:-\S+|[A-Za-z_]\w*=\S*))*\s+([A-Za-z_][\w:-]*\w)",
    re.M,
)
# 呼び出しを探さない task のキー。説明文や警告文に task 名が出る。
PROSE_KEYS = {"desc", "summary", "prompt", "msg", "label"}
# mise.lock を通さずに道具を入れる action。
BANNED_USES = ("go-task/setup-task@", "actions/setup-go@", "actions/setup-java@")


def triggers(workflow):
    # YAML 1.1 は、キーの on を真偽値の True として読む。on: push や on: [push] も dict にそろえる。
    on = workflow.get("on", workflow.get(True)) or {}
    if isinstance(on, str):
        return {on: None}
    if isinstance(on, list):
        return dict.fromkeys(on)
    return on


def step_uses(workflow):
    return [str(step.get("uses", "")) for job in (workflow.get("jobs") or {}).values() for step in job.get("steps", [])]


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


def check_gate(jobs):
    gate = jobs.get(GATE_JOB)
    if gate is None:
        return [f"ci.yml に集約ジョブ {GATE_JOB} がありません。"]
    errors = []
    if gate.get("name") != GATE_NAME:
        errors.append(f"ci.yml の {GATE_JOB} の name が {GATE_NAME!r} ではありません。ruleset が待つ check 名です。")
    if str(gate.get("if", "")).replace(" ", "") != "always()":
        errors.append(f"ci.yml の {GATE_JOB} に if: always() がありません。")
    needs = gate.get("needs", [])
    errors += [f"ci.yml の {job} が {GATE_JOB} の needs にありません。" for job in jobs if job != GATE_JOB and job not in needs]
    return errors


def check_called(name, workflow):
    errors = []
    if "workflow_call" not in triggers(workflow):
        errors.append(f"{name} に workflow_call がありません。")
    if "pull_request" in triggers(workflow):
        errors.append(f"{name} は ci.yml から呼ばれるのに pull_request でも動きます。PR で二重に走り、check 名も二重になります。")
    group = str(workflow.get("concurrency", {}).get("group", ""))
    if not group.startswith(Path(name).stem + "-"):
        errors.append(f"{name} の concurrency の group が {Path(name).stem}- で始まっていません。呼ばれると github.workflow が CI になり、呼ばれた workflow どうしが取り消し合います。")
    return errors


def changed_sh_args(step):
    return set(shlex.split(str(step.get("run", "")).replace("\\\n", " "))) - {"bash", "tooling/ci-changes/changed.sh"}


def changed_sh_globs(workflow):
    # changes ジョブが changed.sh に渡す glob の和集合。呼んでいなければ None。
    globs = None
    for step in (workflow.get("jobs", {}).get("changes") or {}).get("steps", []):
        if "changed.sh" in str(step.get("run", "")):
            globs = (globs or set()) | changed_sh_args(step)
    return globs


def change_scopes(workflow):
    # changes ジョブの出力の名前から、その出力を決める step の changed.sh の引数を引く。
    changes = workflow.get("jobs", {}).get("changes") or {}
    by_step = {step["id"]: changed_sh_args(step) for step in changes.get("steps", []) if step.get("id") and "changed.sh" in str(step.get("run", ""))}
    scopes = {}
    for output, expression in (changes.get("outputs") or {}).items():
        if (m := re.fullmatch(r"\$\{\{\s*steps\.([\w-]+)\.outputs\.\w+\s*\}\}", str(expression).strip())) and m.group(1) in by_step:
            scopes[output] = by_step[m.group(1)]
    return scopes


def job_scope(job, scopes):
    # job の if が参照する changes の出力から、job を動かす glob の和集合を求める。絞りのない job は None。
    hit = [scopes[n] for n in re.findall(r"needs\.changes\.outputs\.(\w+)", str(job.get("if", ""))) if n in scopes]
    return set().union(*hit) if hit else None


def check_paths(name, workflow):
    # push の paths: と changed.sh の引数は同じ一覧である。片方だけ直すと、PR と main で検査の対象が食い違う。
    globs = changed_sh_globs(workflow)
    push = triggers(workflow).get("push") or {}
    if globs is None or "paths" not in push:
        return []
    if set(push["paths"]) != globs:
        only_push, only_args = sorted(set(push["paths"]) - globs), sorted(globs - set(push["paths"]))
        return [f"{name} の push の paths: と changed.sh の引数が違います。push のみ: {only_push}、changed.sh のみ: {only_args}"]
    return []


OUTPUT_REF = re.compile(r"\$\{\{\s*steps\.([\w-]+)\.outputs\.(\w+)\s*\}\}")


def check_outputs(name, workflow):
    # job の outputs が参照する step の出力を、その step が書いているか見る。書いていない出力は空になり、fromJSON などで run ごと落ちる。
    errors = []
    for job_id, job in (workflow.get("jobs") or {}).items():
        runs = {step["id"]: str(step.get("run", "")) for step in job.get("steps", []) if step.get("id") and step.get("run")}
        for output, expression in (job.get("outputs") or {}).items():
            for step_id, written in OUTPUT_REF.findall(str(expression)):
                run = runs.get(step_id)
                if run is None:
                    continue
                if "changed.sh" in run:
                    ok = written == "run"
                else:
                    ok = "GITHUB_OUTPUT" not in run or f"{written}=" in run
                if not ok:
                    errors.append(f"{name} の {job_id} の出力 {output} は steps.{step_id}.outputs.{written} を読みますが、その step はその名前で書いていません（changed.sh は run、それ以外は <名前>= を $GITHUB_OUTPUT へ書く）。")
    return errors


def check_banned(name, workflow):
    return [f"{name} が {u} を使っています。道具は {SETUP_MISE} で mise.lock から入れてください。" for u in step_uses(workflow) if u.startswith(BANNED_USES)]


def read_taskfiles(root_taskfile):
    # タスクの名前と別名から、定義したファイル（リポジトリの根からの相対）と、そのタスクの定義を引く。
    base = root_taskfile.parent
    root = yaml.safe_load(root_taskfile.read_text(encoding="utf-8"))
    docs = {root_taskfile.name: root}
    for include in (root.get("includes") or {}).values():
        relative = include["taskfile"] if isinstance(include, dict) else include
        docs[relative] = yaml.safe_load((base / relative).read_text(encoding="utf-8"))
    defined, bodies = {}, {}
    for relative, doc in docs.items():
        for task_name, task in (doc.get("tasks") or {}).items():
            body = task if isinstance(task, dict) else {}
            for alias in [task_name, *(body.get("aliases") or [])]:
                defined[alias] = relative
                bodies[alias] = body
    return root_taskfile.name, defined, bodies


def names_in(node):
    # task: と deps: と、シェルの中の task <名前>。説明文の中の task は読まない。
    if isinstance(node, str):
        yield from TASK_CALL.findall(node)
    elif isinstance(node, list):
        for item in node:
            yield from names_in(item)
    elif isinstance(node, dict):
        for key, value in node.items():
            if key in PROSE_KEYS:
                continue
            if key == "task" and isinstance(value, str):
                yield value
            elif key == "deps":
                for dep in value or []:
                    yield from [dep] if isinstance(dep, str) else names_in(dep)
            else:
                yield from names_in(value)


def called_tasks(job, defined, bodies):
    # job の run が呼ぶ task と、その task が呼ぶ task。名前から定義したファイルへの対応で返す。
    pending = [n for step in job.get("steps", []) for n in TASK_CALL.findall(str(step.get("run", ""))) if n in defined]
    seen = {}
    while pending:
        task_name = pending.pop()
        if task_name not in seen:
            seen[task_name] = defined[task_name]
            pending += [n for n in names_in(bodies[task_name]) if n in defined]
    return seen


def covers(globs, file):
    # taskfile/ の下は taskfile/*.yml のような glob でまとめて指してよい。それ以外は名前そのものを書く。
    return file in globs or any(g.startswith("taskfile/") and fnmatch.fnmatch(file, g.replace("**", "*")) for g in globs)


def check_inputs(name, workflow, taskfiles):
    # job ごとに、道具の版のファイルと、呼ぶ task を定義した Taskfile のファイルが、workflow の paths と、その job を絞る changed.sh の引数にあるか見る。
    # さもないと、そのファイルだけを変えた PR で、検査が動かない。
    root_name, defined, bodies = taskfiles
    scopes = change_scopes(workflow)
    events = {f"{event} の paths:": (triggers(workflow).get(event) or {}).get("paths") for event in ("push", "pull_request")}
    errors = []
    for job_id, job in (workflow.get("jobs") or {}).items():
        called = called_tasks(job, defined, bodies)
        files = set(called.values()) | ({root_name} if called else set())
        scope = job_scope(job, scopes)
        lists = dict(events) | ({f"changed.sh の引数（{job_id}）": scope} if scope is not None else {})
        uses_mise = SETUP_MISE in [str(step.get("uses", "")) for step in job.get("steps", [])]
        for label, globs in lists.items():
            if globs is None:
                continue
            if uses_mise and not TOOLCHAIN <= set(globs):
                errors.append(f"{name} は setup-mise を使うのに、{label}に {sorted(TOOLCHAIN - set(globs))} がありません。")
            for file in sorted(files):
                if not covers(globs, file):
                    tasks = ", ".join(sorted(t for t, f in called.items() if f == file)[:3] or ["ルートの設定"])
                    errors.append(f"{name} の {job_id} は task（{tasks}）を呼びますが、その定義がある {file} が{label}にありません。")
    return list(dict.fromkeys(errors))


def skips_draft(job, jobs, seen=()):
    # Draft を飛ばす if を持つか、それを持つ job に needs していて、自分の if が状態関数（always() など）で打ち消さない。
    condition = str(job.get("if", "")).strip()
    if condition == DRAFT_SKIP_IF:
        return True
    needs = job.get("needs") or []
    needs = [needs] if isinstance(needs, str) else needs
    if re.search(r"\b(always|cancelled|failure)\(\)", condition):
        return False
    return any(n in jobs and n not in seen and skips_draft(jobs[n], jobs, (*seen, n)) for n in needs)


def check_draft_skip(name, workflow):
    if name not in DRAFT_SKIP:
        return []
    errors = []
    if "ready_for_review" not in ((triggers(workflow).get("pull_request") or {}).get("types") or []):
        errors.append(f"{name} の pull_request の types に ready_for_review がありません。Draft を飛ばすと、Ready にしても動きません。")
    errors += [
        f"{name} の {job_id} の if が {DRAFT_SKIP_IF!r} ではありません（これを持つ job に needs していれば可）。Draft と release-please の PR でも動いてしまいます。"
        for job_id, job in (workflow.get("jobs") or {}).items()
        if not skips_draft(job, workflow["jobs"])
    ]
    return errors


def main():
    directory = Path(sys.argv[1] if len(sys.argv) > 1 else ".github/workflows")
    excluded = read_excluded(Path(sys.argv[2] if len(sys.argv) > 2 else Path(__file__).with_name("excluded.tsv")))
    workflows = {p.name: yaml.safe_load(p.read_text(encoding="utf-8")) for p in sorted(directory.glob("*.y*ml"))}
    root_taskfile = Path(sys.argv[3] if len(sys.argv) > 3 else "Taskfile.yml")
    if not root_taskfile.exists():
        raise SystemExit(f"{root_taskfile} がありません。タスクの定義を読めないので、paths の検査ができません。")
    taskfiles = read_taskfiles(root_taskfile)

    ci = workflows.get("ci.yml")
    if not ci or not ci.get("jobs"):
        raise SystemExit("ci.yml がないか、jobs がありません。")

    errors = check_gate(ci["jobs"])
    if "pull_request" not in triggers(ci):
        errors.append("ci.yml が pull_request で動きません。")

    called = set()
    for job_id, job in ci["jobs"].items():
        if m := USES_LOCAL.match(str(job.get("uses", ""))):
            called.add(m.group(1))
            if job_id != Path(m.group(1)).stem:
                errors.append(f"ci.yml のジョブ {job_id} は、呼ぶ {m.group(1)} のファイル名の stem {Path(m.group(1)).stem} に揃えてください。")
    for name in sorted(called):
        errors += check_called(name, workflows[name]) + check_paths(name, workflows[name]) if name in workflows else [f"ci.yml が呼ぶ {name} がありません。"]

    for name, workflow in workflows.items():
        errors += check_banned(name, workflow) + check_outputs(name, workflow) + check_inputs(name, workflow, taskfiles) + check_draft_skip(name, workflow)
        if name != "ci.yml" and "pull_request" in triggers(workflow) and name not in called | excluded.keys():
            errors.append(f"{name} は pull_request で動きますが、ci.yml から呼ばれておらず、除外の一覧にもありません。")

    for name in excluded:
        if name in called:
            errors.append(f"{name} は ci.yml から呼ばれているので、除外の一覧から消してください。")
        elif name not in workflows or "pull_request" not in triggers(workflows[name]):
            errors.append(f"{name} は pull_request で動く workflow ではないので、除外の一覧から消してください。")

    for error in errors:
        print(f"error: {error}", file=sys.stderr)
    if errors:
        raise SystemExit(1)
    print(f"ci-gate-check OK: 呼ぶ workflow {len(called)} 本、除外 {len(excluded)} 本")


main()
