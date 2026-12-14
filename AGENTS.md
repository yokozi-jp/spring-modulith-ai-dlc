# リポジトリのエージェント設定

## 開発方法

機能の追加、不具合の修正などの開発は `/poteto-mode` で行う。
機能を作り始める前と、外部から入れたスキルの記述が docs の規約や ADR と食い違うときは、`docs/agents/grill-driven-development.md` を読む。
実装が終わったら、Pull Request を作る前に `/thermos` でレビューして指摘をすべて直し、そのあとに Pull Request を Draft で作る（`docs/agents/grill-driven-development.md` のフェーズ4）。

画面、API、ログイン、テナントに関わる変更を確かめるとき、不具合を再現するとき、Pull Request の Evidence を作るときは `/verify-supplier-platform` を使う。
UI を変えた Pull Request では、`/verify-supplier-platform` で変更した画面の screenshot を、PC の幅とスマホの幅の両方で撮り、`gh pr edit --attach` で Evidence に貼る（手順は `/verify-supplier-platform` の「Pull Request への画像の添付」）。
撮る画面は、変更した部品が出るすべての画面と状態にする（例：共通の部品を変えたら、ログイン、ログインの失敗、テナントの選択と切り替え、一覧、通知、エラーの画面）。
一部の画面で代表させない。
ローカルの Grafana で指標（RED、JVM、Hikari、jOOQ）が届くか、同梱ダッシュボードが出るかを確かめるときは `/verify-grafana` を使う。

実装、`/thermos`、`/thermos` の指摘の修正、Pull Request の作成を終えたら（利用者が作業の区切りを先に示したときは、その時点で）、セッションを消去する前に必ず `/correct` を実行する。
`/correct` の扱いは `docs/agents/grill-driven-development.md` の「振り返り」にある。
誤りを直されたとき、検査を足すか強めるときは、`docs/agents/recurring-mistakes.md` を読む。

## テスト

作業の途中にテストを流す前に、`docs/tooling/dev-workflow.md` の「作業の途中にテストを流すとき」を読む。

## Agent skills

スキルを導入、更新する前に `docs/agents/skill-sources.md` を読む。
`.kiro/.kiro-plugins-installed` に載るファイル（cursor-plugins の `kiro/install.sh` が入れたもの）は編集しない。

### Matt Pocock skills

Matt Pocock のスキルを使う前に `docs/agents/matt-pocock-skills/workflow.md` を読む。

### Issue tracker

Issueと仕様はGitHub Issuesで管理する。
詳細は `docs/agents/issue-tracker.md` を参照する。

### Triage labels

Triageでは5種類の標準ラベルを使う。
詳細は `docs/agents/triage-labels.md` を参照する。

### Domain docs

ドメイン文書はsingle-context構成で管理する。
詳細は `docs/agents/domain.md` を参照する。

## Kiro Web

この節は Kiro Web のサンドボックスで作業するときだけに適用する。
WSL では適用しない。
Task、検査、テストを実行する前に、`docs/local-env-setup/kiro-web.md` を読む。
Kiro Web では、tool call の最初に `source docs/local-env-setup/kiro-web.sh` を実行して、道具と PATH を揃える。

## Git

commitとpushの前に、`docs/tooling/dev-workflow.md`の「エージェントがcommitとpushをするとき」を読む。
pushはその文書のとおりbackgroundで実行する。
ファイルを変える作業を始める前に、同じ文書の「git worktreeで作業するとき」に従って、mainのworktreeを使うか、自分のgit worktreeを作るかを決める。

### Commit messages

コミットする前に `docs/repository/commit-messages.md` を読む。
