# 依存パッケージの更新手順

> 手順書に従って依存 package を更新して

この指示で、Electron とその内蔵ランタイム、開発・CI 用 Node.js、npm の直接・間接依存、同梱 FFmpeg / ffprobe を調査し、必要な変更だけを作業ブランチに反映して検証・報告する。調査のみの指定があれば、手順 3 までで止める。コミット、push、PR、マージ、タグ作成、公開は別途指示があった場合に行う。リリース準備の依頼を受けたら[リリース手順](release.md)に進む。

**更新の単位は、このアプリで対処が必要な脆弱性と、その修正に必要な依存一式。** 新版の存在、監査の件数、上流の severity だけでは更新しない。対象がなければ、ファイルを変更せずに判断根拠を報告して完了する。

## 1. 現在の構成と既知の脆弱性を調べる

調査日時（日本時間）と基準コミットを記録する。`git status --short --branch` で作業中の変更を把握し、`git log` で前回の依存更新と暫定対策の理由を確認する。前回から増えた脆弱性と、以前保留したものの両方を調べる。

[.node-version](../.node-version) の Node.js を使い、リポジトリ直下で以下を実行する。結果は更新後に比較できるよう作業ツリー外に保存する。

```sh
git rev-parse HEAD
node -v
npm -v
npm config get min-release-age
npm config get min-release-age-exclude
npm ls --all --package-lock-only
npm audit --json
npm audit --omit=dev --json
```

監査は脆弱性の検出でも非ゼロ終了する。結果の JSON を読み、通信失敗や監査不能を 0 件と扱わない。`npm outdated` は候補を探す補助に限る。依存が未導入、または手元の版が lock と異なる場合は、一時的な作業コピーで現行の `npm ci` を行ってから実体を確認する。

[npm audit の対象](https://docs.npmjs.com/cli/v11/commands/npm-audit/)から漏れるものもあるため、以下を突き合わせる。

- **npm** — [package.json](../package.json) の指定範囲と [package-lock.json](../package-lock.json) の全解決版を区別する。直接依存と監査で挙がった間接依存の [GitHub Advisory Database](https://github.com/advisories)、各プロジェクトの Security Advisories・リリースノートを確認する。`npm explain パッケージ名` と `npm ls パッケージ名 --all` は lock と一致する環境で実行し、親ごとの複数版、OS 限定の依存も追う。
- **Electron** — `devDependencies` にあっても配布物の実行基盤。[Electron の勧告](https://github.com/electron/electron/security/advisories)と[リリース履歴](https://releases.electronjs.org/)を調べる。`npm run test:electron:runtime` が出力する `process.versions` の electron・chrome・node・undici を記録し、Chromium、[Node.js](https://nodejs.org/en/blog/vulnerability)、[Undici](https://github.com/nodejs/undici/security/advisories) の修正とバックポートを照合する。開発用 Node.js、内蔵版、npm 版は別々に判定する。
- **FFmpeg** — [固定ソース](../scripts/ffmpeg/source.json)と[ビルド構成](../scripts/ffmpeg/config.mjs)を [FFmpeg Security](https://ffmpeg.org/security.html) と安定ブランチの修正履歴に照らす。Electron 内のメディア処理とは区別する。

## 2. 脆弱性ごとに、このアプリでの深刻度を判定する

勧告の ID・URL、上流 severity、影響範囲、修正済みの系列と版を控える。次に現在のコード、設定、配布物を調べ、以下を具体的に説明できるようにする。同じパッケージでも問題ごとに判定を分ける。

1. **到達経路** — 外部入力から該当 API まで呼び出し元をたどり、ファイル名・関数・設定を根拠にする。利用者のアプリ、開発環境、CI・署名・配布工程のどこで動くか。クライアント専用か、必要な機能・OS・CPU・オプションが有効か。
2. **発生しやすさ** — 誰が入力を制御できるか。通常の配信や通信切断でも起きるか、接続先の侵害、特別な操作や権限が必要か。常時の自動監視、接続回数、リダイレクト、既存の制限や回避策を考慮する。
3. **実害と復旧** — 失敗するのはプレビュー 1 枚か、録画 1 本か、メインプロセスごと全録画・検知が止まるか。自動再接続までの欠落、復旧不能な録画、Cookie・鍵の流出、配布物の改ざんも評価する。

| このアプリでの判定 | 判断の目安                                                                                       | 既定の対応                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| 高                 | 現実的な入力で全録画の停止、重大な取りこぼし、コード実行、秘密情報流出、配布物の侵害が起こり得る | 優先して修正。すぐに更新できない場合は残る危険と暫定策を先に報告する |
| 中                 | 条件は限られるが、通常利用で録画や検知の一部に実害があり得る                                     | 修正による効果が回帰リスクを上回れば今回更新する                     |
| 低                 | 成立条件が厳しく、影響も局所的で自動回復する                                                     | 原則据え置き。再評価する条件を残す                                   |
| 対象外             | 影響範囲外、該当機能が無効、問題の API に入力が届かないことを確認できた                          | 据え置き。根拠を残す                                                 |
| 未確定             | 実体の版、到達性、修正の取り込みが不明                                                           | 追加調査する。重大な影響を否定できなければ未解決として明示する       |

発生しにくくても被害が重大な場合は、必要な前提が現実に成立するかを個別に判断する。たとえば「外部からの入力が必要」という条件でも、配信データを自動取得する経路と、開発者が手元で用意する固定データでは発生しやすさが異なる。上流と判定が異なる場合は理由を明記する。

### 判断例（v0.7.2 更新時の構成）

以下は調べ方の例。毎回、現在の実装と勧告で判定し直す。

- **[ws](https://github.com/websockets/ws/security/advisories)** — [視聴](../src/main/core/nico/watch-session.ts)と[タイムシフト](../src/main/core/nico/timeshift-session.ts)はクライアント。サーバー専用の問題と、圧縮を交渉したクライアントでも起きる問題を分ける。[AutoPush](../src/main/vendor/web-push/autopush-client.ts) のグローバル WebSocket には別の実装が使われる。
- **[Undici の HTTP/1.1 切断時の異常終了](https://github.com/nodejs/undici/security/advisories/GHSA-h5rf-4xrf-76mc)** — [起動時の Agent 設定](../src/main/index.ts)で内蔵 `fetch` と npm 版 `request` がどの実装を通るか確認する。内蔵版の番号だけでは対策の有効性は分からない。HTTP の対策を WebSocket にも有効とみなさない。
- **[js-yaml のリソース消費](https://github.com/nodeca/js-yaml/security/advisories/GHSA-2xrw-5p2q-h55j)** — 開発用の直接依存でも `electron-updater` が配布版で更新情報を解析する。配信元と入力の制御条件、実際に梱包された版を調べる。
- **FFmpeg** — ネットワークを無効にしても配信データはパイプから入る。録画の `-c copy` に加え、ストリーム解析と[プレビュー](../src/main/core/nico/preview-image.ts)のデコード・縮小・JPEG 出力を確認する。無効なコーデックだけの問題は見送る。

## 3. 更新対象とバージョンを決める

1. 更新が必要な問題をまとめ、**すべての該当修正を含む、保守中の安定版**を列挙する。現在の系列のパッチ版を優先し、修正の揃う最小限の変更を選ぶ。最初の修正版に回帰があれば後続の修正版も調べる。系列移行は現系列に必要な修正が提供されない場合などに理由を示して行う。
2. **npm 公開後 7 日**を確認する。Electron を含め、新たに解決する各版の `npm view パッケージ名 time --json` の該当バージョンの日時に 7 日を加える。GitHub のタグ日時や `modified` は使わない。[.npmrc](../.npmrc) と [npm の設定](https://docs.npmjs.com/cli/v11/using-npm/config/#min-release-age)を維持する。Node.js 本体と FFmpeg の公式ソースは npm の制限の対象外。
3. **候補そのものの不具合**を調べる。現行版から候補までの変更履歴、上流の未解決・修正済み issue、後続版の修正、非推奨・撤回、対応 OS と Node.js の条件を確認する。起動不能、録画停止、通信・Cookie・更新失敗、macOS arm64 / Windows x64 固有の回帰を重点的に調べる。候補に残る別の脆弱性も手順 2 で評価する。
4. 現行維持、候補への更新、修正版待ちを比較する。必要な修正がない旧版には上げない。待つ場合は理由、暫定策、再評価日（日本時間）または条件を示す。7 日を待つ危険が大きい場合だけ、対象の `名前@版`、通常導入可能日時、待つリスクと早期導入リスクを示してユーザーに例外承認を求める。

変更前に手順 6 の表で対象と候補版を整理する。各変更を勧告または修正に必要な親・子の依存関係に結び付けられなければ、その変更は含めない。通常の更新はそのまま進める。承認待ちの対象は切り離し、独立して安全に進められるものを続ける。過去の `ws`・`js-yaml` 等の承認は引き継がない。

## 4. 選んだ変更だけを反映する

作業中の変更を保持し、専用ブランチを作るか今回の作業ブランチを使う。以下のシェル例の `name` と `target` には選定済みの名前と正確な版を入れる。**変更コマンドは対象に合う 1 つだけ**を実行し、その都度差分を確認する。

```sh
npm view "$name@$target" dist.integrity scripts dependencies engines deprecated --json

# 完全固定の実行時依存の例
npm install --save-exact --package-lock-only --ignore-scripts "$name@$target"
git diff -- package.json package-lock.json
```

- 完全固定の開発用依存（Electron など）は上の install に `--save-dev` を加える。既存の指定範囲内で lock のみ更新する場合は `npm update "$name" --package-lock-only --ignore-scripts` を使う。
- 既存の固定・範囲指定と依存区分を保つ。`npm update` は候補より新しい版を選ぶことがある。解決結果が計画と違えば、そのまま採用せず再選定する。間接依存はまず親の許容範囲内で解決し、必要なら親の最小更新を検討する。無関係な一括更新、`npm audit fix --force`、互換性を無視した `overrides` は使わない。
- 7 日ルールの承認を得た場合のみ、該当する完全指定の install コマンドに `--min-release-age-exclude="$name"` を付ける。除外は名前単位なので、同名の別バージョンを含め未承認の版が入っていないことを lock 差分で確認する。設定ファイルは変えない。
- 新規・変更された間接依存も含め、取得元、integrity、公開日時、インストール時のスクリプトを確認する。必要なら隔離した作業コピーで `npm ci --ignore-scripts` を使って内容を読む。`allowScripts` は内容を確認した必要な版だけ許可し、不要になった許可を整理する。確認後に `npm ci` で再現する。
- **Electron / Node.js** は [通信ランタイムの確認手順](development.md#electron-更新時の通信ランタイムの確認)に従う。内蔵版で修正済みなら暫定策の撤去可否を検証する。直接利用する npm 版 Undici は別に判断する。Electron のメジャー移行時は [baseline.json](../scripts/electron/baseline.json) を更新前の版にする。開発用 Node.js を更新するときは `.node-version` を変更し、その実体で再検証する。
- **FFmpeg** は[公式アーカイブの署名を確認](https://ffmpeg.org/download.html)して SHA-256 を算出し、`scripts/ffmpeg/source.json` の version・url・sha256 を揃える。[ビルドと再配布の手順](ffmpeg.md)に従い、x86 の `accurate_rnd` 回避策は上流修正の取り込みと Windows 実体での色検証を踏まえて再評価する。
- [開発資料](development.md)や [FFmpeg の資料](ffmpeg.md)の現行版・回避策の説明を実装と揃える。過去の検証記録は残す。

## 5. 検証する

1. 手順 1 の監査 2 種と依存ツリーを再取得する。各勧告について全経路での解決版と実際の対策を確認し、新規・残存分も再評価する。監査件数が減っても、別の親の下に影響版が残っていれば区別して報告する。
2. `npm run format` → `npm run lint` → `npm run typecheck` → `npm test` → `npm run build` の順に実行する。`git diff --check` と `git status --short` で意図しない差分がないか確認する。
3. 変更した経路に応じて[依存更新時の回帰テスト](dependency-testing.md)を実行する。配布物に影響する場合は、[CI の package ジョブ](../.github/workflows/ci.yml)に合わせて以下を行う。

```sh
npm run ffmpeg:build
npm run ffmpeg:verify
npm run test:recording
npm run test:electron:auth
npm run test:electron:runtime
npm run test:electron
npm run test:electron:prepare-baseline
npm run test:electron:upgrade
npm run test:electron:recovery
```

- macOS arm64 では `npx electron-builder --mac --arm64 --publish never`、Windows x64 では `npx electron-builder --win --x64 --publish never` を各 OS で実行し、続けて `npm run ffmpeg:verify-artifacts` で梱包後の録画と更新ダウンロードを検証する。ローカルでは CI 同様 `CSC_IDENTITY_AUTO_DISCOVERY=false` を設定する。片方だけの成功で両 OS を確認済みにしない。
- 自動テストは偽サーバーを使う。録画コア変更時は別途、公開中の番組で `npx tsx scripts/record.ts "$program_id" 30 "$work/recordings"` を実行する。`program_id` は実際の lv 番号、`work` は新規の一時ディレクトリとし、`NICO_USER_SESSION` を外す。Electron 更新時は実体で録画・停止も確認する。検証用 Electron は常に `NLR_USER_DATA` と `NLR_OUTPUT_DIR` の両方を一時領域に向け、本番設定・録画には触れない。
- 回帰を検出した場合は更新単位で切り分け、候補を選び直して再検証する。ログインが必要な push 登録・フォロー監視や実インストーラーの適用は自動テストの対象外。関係する場合は未確認として人間に確認を依頼する。

## 6. 結果を報告する

調査日時・基準コミット、更新の有無と理由を先に伝える。判断した脆弱性ごとに次の形式でまとめる。対象なし、未調査、検証失敗は区別する。

| 対象・現行 → 候補 / 適用版 | 勧告リンク・上流 severity | このアプリでの判定・入力経路・実害 | 更新 / 保留 / 対象外の理由・回帰リスク | 残る対策・再評価時期 |
| -------------------------- | ------------------------- | ---------------------------------- | -------------------------------------- | -------------------- |

監査の前後差、変更ファイル、実行した検証と OS 別の結果、未確認事項を添える。変更しなかった場合は、実施していない更新後の検証を成功扱いしない。
