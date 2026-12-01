#!/usr/bin/env bash
# api-gen-reminder.test.sh: checks the PostFileSave hook in api-gen-reminder.json.
# The hook has no script. Kiro tests the matcher with `new RegExp(matcher).test(file_path)` and appends
# the prompt to the write tool's result, so this test runs the matcher in Node against file paths
# and reads the prompt.
# Run: bash .kiro/hooks/api-gen-reminder.test.sh

set -u

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
definition="$here/api-gen-reminder.json"
failures=0

fail() {
  echo "FAIL: $1"
  failures=$((failures + 1))
}

jq -e '.version == "v1" and (.hooks | length) == 1 and .hooks[0].trigger == "PostFileSave" and .hooks[0].action.type == "agent"' "$definition" >/dev/null ||
  fail "api-gen-reminder.json is not one PostFileSave hook with an agent action (a command's output on PostFileSave never reaches the agent)"
prompt="$(jq -r '.hooks[0].action.prompt' "$definition")"
for text in 'task api-gen' docs/web-api/runbook-api-change.md; do
  printf '%s' "$prompt" | grep -qF "$text" || fail "the prompt lacks $text"
done
[ -f "$root/docs/web-api/runbook-api-change.md" ] || fail "the prompt points to docs/web-api/runbook-api-change.md, which does not exist"
[ "${#prompt}" -le 400 ] || fail "the prompt is ${#prompt} characters; keep it short, because Kiro appends it to every matching write"

# matches <path>...: prints the paths that the matcher matches, with the regular expressions of JavaScript as Kiro uses them.
matches() {
  node -e 'const re = new RegExp(process.argv[1]); for (const p of process.argv.slice(2)) if (re.test(p)) console.log(p);' "$(jq -r '.hooks[0].matcher' "$definition")" "$@"
}

for path in \
  backend/src/main/java/com/example/demo/ordering/presentation/web/OrderController.java \
  backend/src/main/java/com/example/demo/ordering/presentation/web/CreateOrderRequest.java \
  /home/user/spring-modulith-ai-dlc-worktree/backend/src/main/java/com/example/demo/payment/presentation/web/PaymentSummaryResponse.java; do
  [ -n "$(matches "$path")" ] || fail "the matcher does not match $path"
done
for path in \
  backend/src/main/java/com/example/demo/ordering/application/OrderService.java \
  backend/src/test/java/com/example/demo/ordering/presentation/web/OrderControllerTest.java \
  backend/src/main/java/com/example/demo/ordering/notpresentation/web/X.java \
  backend/src/main/resources/messages.properties \
  openapi/openapi.yaml \
  frontend/packages/api/src/generated/endpoints/order/order.ts; do
  [ -z "$(matches "$path")" ] || fail "the matcher matches $path"
done

real="$(cd "$root" && find backend/src/main/java \( -name '*Controller.java' -o -path '*/presentation/*.java' \) -type f | sort)"
[ -n "$real" ] || fail "found no Controller under backend/src/main/java"
mapfile -t real_paths <<<"$real"
missed="$(comm -23 <(printf '%s\n' "$real") <(matches "${real_paths[@]}" | sort))"
[ -z "$missed" ] || fail "the matcher misses these files: $missed"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"
