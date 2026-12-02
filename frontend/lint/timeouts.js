// lint の検査は vp lint を別プロセスで起動し、所要時間は CPU の空きに比例する。
// 他の worktree の検査と並ぶ pre-push では、5 秒の既定も 60 秒の打ち切りも超え、別の worktree の Gradle が走る開発機では 120 秒も超えた。
// 打ち切りと test の制限時間は、ここだけで決める。
export const lintProcessTimeoutMs = 180_000;
// better-tailwindcss の worker の待ち時間。打ち切りより短くし、負荷で超えたときは診断を出さずに通るのではなく、エラーで落ちるようにする。
export const lintWorkerTimeoutMs = lintProcessTimeoutMs - 30_000;
export const lintTestTimeoutMs = lintProcessTimeoutMs + 30_000;
