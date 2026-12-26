# リリース手順

依存更新・機能追加・不具合修正に共通の手順。対象は [honishi/nico-live-recorder](https://github.com/honishi/nico-live-recorder) の macOS arm64 と Windows x64。

## 指示と作業範囲

| 指示例                                                        | エージェントが行う作業                                                                                  | 完了時の状態                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 手順書に従って v0.7.3 のリリース準備を進めてください          | 手順 1〜8。対象変更のコミット、PR・CI、マージ、バージョン更新、push、配布物の検証、リリースノートの記入 | GitHub Release は Draft。利用者には未公開   |
| v0.7.3 をプレリリースとして公開してください                   | 手順 9。公開後に手順 10 の実機確認をユーザーに依頼                                                      | 誰でもダウンロード可能。Latest は前の正式版 |
| 両 OS の動作確認が完了しました。v0.7.3 を正式公開してください | 手順 11〜12。同じリリースを正式版に変更し、公開状態を確認                                               | 新しい正式版が Latest                       |

表の版番号は例。**準備の依頼では Draft まで。プレリリース公開と正式公開は、それぞれ明示された範囲で行う。** 動作確認の完了報告だけで公開しない。「PR まで」「push は自分で行う」などの指定があれば優先する。[依存更新だけの依頼](dependency-updates.md)ではこの手順を開始しない。

別セッションで再開するときは、指示された版・現在のブランチ・PR・リモートのタグとコミット・Actions・[Releases](https://github.com/honishi/nico-live-recorder/releases) の状態を照合する。済んだ手順は繰り返さず、不一致があれば原因を確認する。特に既存のタグを動かしたり、同じ版の Release を重複作成したりしない。

## 準備から Draft まで

### 1. 対象を確定し、作業ブランチから PR を作る

- `git status --short --branch`、`git remote -v`、`git fetch origin --tags` で作業内容と公開先を確認する。未コミットの変更や未 push のコミットに、対象外の作業が混ざっていないか確認する。
- `gh release view --json tagName,url` で現在の Latest を記録する。これを前回の正式版とし、差分と自動更新の確認に使う。新しい版はこれより大きい通常の `X.Y.Z` とする。プレリリース検証にも同じ版を使う。
- [AGENTS.md](../AGENTS.md) の規約に従い、[固定の Node.js](../.node-version) で各コミット前に `npm run format` → `npm run lint` → `npm run typecheck` → `npm test` を実行し、差分を確認する。対象の変更を作業ブランチにコミットし、`git push -u origin HEAD` 後に `main` 向け PR を作成する。既存の PR があれば使う。
- 変更に応じて[回帰テスト](dependency-testing.md)や実放送での録画・停止を確認し、PR に結果と未確認事項を記載する。検証用 Electron は必ず `NLR_USER_DATA` と `NLR_OUTPUT_DIR` を一時領域に向ける。本番の設定・録画には触れない。

すでに対象が `main` に取り込まれていれば、PR やマージをやり直さず、その `main` の CI と前回の正式版からの差分を確認して手順 4 へ進む。

### 2. 対象コミットの CI を確認する

対象の PR 番号を `pr` に指定し、`gh pr checks "$pr" --watch` などで最新コミットの [CI](../.github/workflows/ci.yml) を確認する。Ubuntu・Windows の check、FFmpeg ソース取得、macOS arm64・Windows x64 の package がすべて成功してから進む。修正したら新しいコミットで再確認する。PR の macOS ビルドは未署名。

### 3. main にマージする

`git switch main` で移動して `git pull --ff-only origin main` で同期する。CI が成功した PR の先端コミットを `head_sha` に指定し、`git merge --no-ff --no-commit "$head_sha"` で取り込む。競合があれば解消し、手順 1 の検証を通してマージコミットを作る。すでに検証用 PR を閉じていても、対象コミットが `main` に含まれているかは別に確認する。

### 4. アプリのバージョンを更新してコミットする

以下はリポジトリ直下でのシェル例。`version` は先頭の `v` を除いた指定版、`tag` は `v` 付きのタグ、`previous` は手順 1 のタグとする。再開時も同じ値を使う。

```sh
tag="v${version:?対象バージョンを設定してください}"
npm version "$version" --no-git-tag-version
git diff -- package.json package-lock.json
```

[自動コミット・タグ作成を無効にして](https://docs.npmjs.com/cli/v11/commands/npm-version/)、`package.json` と `package-lock.json` のルートの版だけが揃って変わったことを確認する。手順 1 の検証を通し、この 2 ファイルだけを `chore(release): bump version to X.Y.Z` としてコミットする。

### 5. 注釈付きタグを作成し、main とタグを push する

前回の正式版からの全変更を `git log --oneline "$previous..HEAD"` と `git diff --stat "$previous" HEAD` で確認する。作業ツリーがクリーンで、`HEAD` が公開対象のバージョン更新コミットであることを確認する。

```sh
git tag -a "$tag" -m "Release $tag" &&
  git push origin main &&
  git push origin "refs/tags/$tag"
```

各操作が成功してから次へ進む。push 後にリモートの `main`、タグが指すコミット、PR の取り込み状態を確認する。タグの push で [Release](../.github/workflows/release.yml) が起動する。`workflow_dispatch` は[署名・公証を含む試験用](mac-signing.md#リリース-ci)で、Draft は作成されない。

### 6. Release の完了を確認する

`gh run list --workflow release.yml --event push` から対象タグ・コミットに一致する実行を選び、`gh run watch "$run_id" --exit-status` などで追う。`main` の CI も確認する。

- macOS は Developer ID 署名・公証と、DMG / ZIP 展開後の [Gatekeeper 検証](mac-signing.md#配布成果物の検証)まで成功していること。
- Windows は未署名の NSIS インストーラーを生成し、展開後の検証に成功していること。
- 両 OS で [FFmpeg の検証](ffmpeg.md#検証とリリースの条件)、[配布アプリの録画・更新ダウンロード試験](dependency-testing.md#配布アプリの録画テスト)、Draft へのアップロードまで成功していること。

**片方の OS が完了した時点でも Draft は作られる。** 不足や失敗があれば公開せず、実行 URL と失敗ステップを確認する。通信障害なら同じタグの失敗ジョブを再実行し、Apple の契約同意が必要ならユーザーに対応を依頼してから再実行する。再実行後は添付ファイル一式を再確認する。コード修正が必要な場合は修正版の準備に戻る。

### 7. Draft の添付ファイルを検証する

`gh release view "$tag" --json tagName,isDraft,isPrerelease,url,assets` で対象タグの Draft を確認する。現在の [配布設定](../electron-builder.yml) では次の **8 ファイル**が揃い、各ファイルが空でなく、別の版の添付がないことを確認する。GitHub が自動表示するソースコードのアーカイブは数えない。

| 対象    | 配布ファイル                                                               | 更新情報と差分ファイル                                  |
| ------- | -------------------------------------------------------------------------- | ------------------------------------------------------- |
| macOS   | `NicoLiveRecorder-X.Y.Z-arm64.dmg`、`NicoLiveRecorder-X.Y.Z-arm64-mac.zip` | `latest-mac.yml`、左の 2 ファイルそれぞれの `.blockmap` |
| Windows | `NicoLiveRecorder-Setup-X.Y.Z.exe`                                         | `latest.yml`、左のファイルの `.blockmap`                |

認証済みの [GitHub CLI](https://cli.github.com/manual/gh_release_download) で空の一時ディレクトリにダウンロードし、[既存の検証処理](../scripts/updates/verify.mjs)で両 OS の更新情報の版、参照ファイル、サイズ、SHA-512、対応する差分ファイルを照合する。対象タグのコードと依存が揃った環境で実行する。

```sh
assets=$(mktemp -d)
gh release download "$tag" --dir "$assets"
node --input-type=module - "$assets" "$version" <<'NODE'
import { verifyUpdateArtifacts } from './scripts/updates/verify.mjs';
const [, , directory, version] = process.argv;
for (const platform of ['darwin', 'win32']) {
  await verifyUpdateArtifacts(directory, version, platform);
}
NODE
```

公開時に同じ配布物か確認できるよう、添付の名前・サイズ・ハッシュを控える。`(cd "$assets" && shasum -a 256 ./*)` で全ファイルのハッシュを記録できる。更新情報の SHA-512 は配布物との整合性、ここで控えた SHA-256 は公開前後の同一性の確認に使う。

### 8. リリースノートを書いて Draft を報告する

`git log "$previous..$tag"` と `git diff "$previous" "$tag"` から利用者に関係する変更を拾う。[過去のリリース](https://github.com/honishi/nico-live-recorder/releases)に合わせ、タイトルはタグ名、本文は簡潔な日本語にする。内部の依存名や CI の詳細は省き、影響や必要な操作を書く。セキュリティ修正の効果を過大に書かない。[FFmpeg のライセンス案内](ffmpeg.md#検証とリリースの条件)は README とアプリ内にあるため、定型文を追加しない。

```md
**vA.B.C からの変更点**

- 利用者に関係する変更を 1 項目ずつ書きます。

**ダウンロード**

Assets から、お使いの環境に合うファイルを選んでください。

- macOS（Apple Silicon）：`.dmg`
- Windows（x64）：`.exe`

[使い方](https://github.com/honishi/nico-live-recorder#readme)
```

`vA.B.C` を前回の正式版に置き換え、合意済みの文面があれば優先する。既存の手書きの内容を確認し、本文を作業ツリー外のファイルに保存してパスを `notes` に設定する。対象が Draft のままであることを確認して `gh release edit "$tag" --title "$tag" --notes-file "$notes"` で反映する。再取得して本文と Draft 状態を確認する。

**準備完了の報告**には Draft と Actions の URL、版・タグのコミット、OS 別の結果、添付の照合結果、本文、残る確認事項を含める。準備だけの依頼はここで完了する。

## プレリリースと実機確認

### 9. 承認された版を Pre-release として公開する

プレリリースは誰でもダウンロードできる。対象の Draft・タグ・添付が手順 7〜8 と同じで、現在の Latest が想定どおりであることを確認する。[GitHub CLI の編集操作](https://cli.github.com/manual/gh_release_edit)で同じ Release を公開する。

```sh
gh release edit "$tag" --draft=false --prerelease=true --latest=false
```

`isDraft=false`、`isPrerelease=true` と、[Latest](https://github.com/honishi/nico-live-recorder/releases/latest) が前の正式版のままであることを確認する。公開 URL と更新元・更新先の版をユーザーに伝える。

### 10. ユーザーが macOS・Windows で自動更新を確認する

1. 両 OS で更新元の正式版（設定がある v0.7.2 以降）を使う。設定と録画履歴を控え、録画・取得が終わってから操作する。
2. 「設定」→「情報」で「プレリリース版も更新対象に含める」をオンにして「更新を確認」を押す。前回の確認から 60 秒以内なら待つ。表示された更新先が対象の版か確認する。
3. ダウンロード完了後に「再起動して更新」を押す。再起動後の版、設定・履歴の保持、監視の再開、録画・停止を確認する。確認後はプレリリース設定をオフに戻す。
4. OS ごとに更新元 → 更新先、成功・失敗、気付いた点を報告してもらう。問題があれば正式公開を保留する。同じ版は再取得されないため、バイナリの修正が必要なら版を上げて手順 1 からやり直す。

更新元に設定がない場合や、ユーザーが正式版での確認を指定した場合は、直接公開する旨の明示的な指示を受けて手順 11 に進む。その場合は正式公開後に設定をオフのまま両 OS で確認する。試験専用ビルドや異常系の確認は[開発時の更新検証](development.md#更新の検証)と [Windows 試験手順](windows-update-testing.md)を参照する。

## 正式公開と完了確認

### 11. 正式公開の指示を受け、同じ Release を Latest にする

対象版・実機確認の結果・公開指示を照合する。前回の確認以降に別の正式版が出ていないこと、タグのコミットと添付ファイルが確認済みのものと一致することを確認する。再ビルド、再タグ付け、再アップロードは行わない。

```sh
gh release edit "$tag" --draft=false --prerelease=false --latest
```

### 12. 公開状態と自動更新の配信内容を確認する

- `gh release view "$tag" --json tagName,isDraft,isPrerelease,url,assets,body` でタグ・本文・添付を確認する。`isDraft` と `isPrerelease` はともに `false`。`gh release view --json tagName,url` でも対象が [Latest](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) として返ることを確認する。
- 公開 URL から認証なしで添付ファイルを取得できることを確認する。手順 7 の記録と照合し、`latest-mac.yml` と `latest.yml` が両方とも今回の版と配布ファイルを指すことを確認する。
- プレリリースで更新済みの端末は同じ版に再更新されない。通常の更新経路も実機で試す場合は、旧正式版を残した別環境で設定をオフにして確認する。
- 正式版の URL、Latest・配布物・更新情報の確認結果、両 OS の実機確認結果と未確認事項を報告する。公開後の実機確認が残る場合は公開完了と検証完了を区別する。
