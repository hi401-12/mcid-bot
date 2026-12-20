# mcid-bot

Discordサーバーの中で、メンバーが自分のMinecraft ID（MCID）を登録して検索できるBotです。Java版（JE）と統合版（BE）を各1件、サーバーごとに登録できます。Minecraftサーバーとの接続や、PCのつけっぱなしは不要です。

**データ提供: [mcprofiles.me](https://mcprofiles.me/docs)**

> 登録の返信は本人だけに届きます。登録した名前とDiscordアカウントの対応は、同じサーバーのメンバーが検索できます。「確認済み」はAPIでアカウントが見つかったという意味です。登録者がそのアカウントを所有しているかどうかは確認できません。

## Windowsで初めて使うとき

必要なものは [Node.js](https://nodejs.org/)（24.12以上のLTS推奨）、[Cloudflare](https://dash.cloudflare.com/)、[Discord Developer Portal](https://discord.com/developers/applications) です。Bot専用の新しいDiscordアプリを使ってください。

### 1. Discordでアプリを作る

1. Developer Portalで **New Application** を押して名前を決めます。
2. **General Information** の **Application ID** と **Public Key** の位置を確認します。説明欄には「サーバー内でMinecraft IDを登録・検索できます。データ提供: mcprofiles.me」と記入します。
3. **Installation** で **Guild Install** を有効にします。ユーザー個人へのインストールは不要です。Install Link は **Discord Provided Link** を選択し、Default Install Settings の Guild Install で `applications.commands` と `bot` を選びます。Botに管理者権限や特権インテントは不要です。
4. 変更を保存し、Install Link を開いてテスト用サーバーに追加します。アプリの招待にはサーバーを管理できるアカウントを使います。
5. **Interactions Endpoint URL** は手順3で入力します。

### 2. PCでプロジェクトを用意する

[ZIPをダウンロード](https://github.com/hi401-12/mcid-bot/archive/refs/heads/main.zip)し、「すべて展開」を押します。展開後、`package.json` が見えるフォルダー内で右クリックし「ターミナルで開く」を選びます。PowerShellで次を1行ずつ実行します。

```powershell
node --version
npm.cmd ci
npm.cmd run verify
```

`verify` は型チェック、ローカルのWorkers・D1を使ったテスト、公開前のビルドを実行します。テストではDiscordとmcprofiles.meの応答を再現します。実際のサーバーには投稿しません。

### 3. Cloudflareに公開する

Cloudflareで初めてWorkersを使う場合、ダッシュボードの Workers & Pages で案内に従い `workers.dev` のサブドメインを設定してください。すでに同名のWorker（`mcid-bot`）を別用途で使っている場合は、先に `wrangler.toml` の `name` を変更してください。

```powershell
npm.cmd run setup
```

1. **Public Key**（64桁の英数字）を貼り付けてEnterを押します。BotトークンやClient Secretはここに入れません。
2. ブラウザでCloudflareにログインしてWranglerのアクセスを許可します。
3. スクリプトがD1（データベース）を作成し、IDを手元の `wrangler.toml` に反映します。既存の同名DBを再利用する場合は、このBot用のDBか確認して `yes` と入力します。テーブル作成の確認が出たら `y` を入力します。
4. Worker（Discordのリクエストを受け取るプログラム）が公開されます。Public Key は `DISCORD_PUBLIC_KEY` としてWorkerに設定されます。
5. 表示されたURLの末尾に **`/interactions`** を付け、Discordの **General Information → Interactions Endpoint URL** に貼り付けて保存します。

入力例は `https://mcid-bot.example.workers.dev/interactions` です。`example` の部分を含め、実際に表示されたURLを使ってください。ブラウザで開くと `POST only` になるのは正常です。Discordからの署名付きPOSTで動作します。

<details>
<summary>手動で設定する場合や、途中から再開する場合</summary>

次のコマンドを順に使います。作成済みのDBは再作成せず、`npx.cmd wrangler d1 list` でIDを確認します。

```powershell
npx.cmd wrangler login
npx.cmd wrangler d1 create mcid-bot-db --no-update-config
```

`wrangler.toml` の `database_id` のゼロだけの値を、取得したD1のUUIDに置き換えて保存します。`binding = "DB"` はそのままにします。

```powershell
npm.cmd run db:remote
npm.cmd run deploy
npx.cmd wrangler secret put DISCORD_PUBLIC_KEY
```

最後の入力欄にDiscordの公開鍵を貼り付けます。更新時は設定済みの `database_id` を維持し、`npm.cmd run db:remote`、`npm.cmd run deploy` を順に実行します。公開鍵を変えるときだけ再度 `secret put` を使います。
</details>

### 4. Discordにコマンドを登録する

PowerShellで初回のみ次を実行します。

```powershell
Copy-Item .env.example .env
notepad.exe .env
```

| 設定項目 | 入れる値 |
| --- | --- |
| `DISCORD_APPLICATION_ID` | General Information の Application ID |
| `DISCORD_BOT_TOKEN` | 同じアプリの Bot 画面で発行したトークン。先頭の `Bot ` は不要 |
| `DISCORD_GUILD_ID` | テストするサーバーのID。Discordの詳細設定で開発者モードを有効にし、サーバーアイコンを右クリックしてコピー |

各行の `=` の右側に記入して上書き保存します。Botトークンは秘密です。チャット・スクリーンショット・GitHubに載せないでください。トークンを再発行すると以前の値は使えなくなります。

```powershell
npm.cmd run commands
```

6件の「登録完了」が出たら、Discordの対象サーバーで `/` を入力してください。Botトークンはコマンド登録のときだけ使用します。登録が済んだら `.env` のトークン欄を空にしてもBotは動きます。WorkerにはBotトークンを渡しません。

複数サーバーに導入する場合は `DISCORD_GUILD_ID=` を空にしてグローバル登録します。テスト用のサーバー登録とグローバル登録は別枠です。両方を同時に使うと同名のコマンドが残ることがあります。登録スクリプトは対象の範囲で同名のコマンドだけを作成・更新します。

## 使い方と動作確認

| コマンド例 | 確認する結果 | 返信を見る人 |
| --- | --- | --- |
| `/register edition:JE mcid:自分の名前` | APIから取得した正しい表記で登録 | 本人 |
| `/register edition:BE mcid:自分のゲーマータグ` | Geyserに記録がない場合は未確認で追加 | 本人 |
| `/edit edition:JE mcid:新しい名前` | 成功時のみ更新。同じUUIDなら表示名の違いだけ反映 | 本人 |
| `/mcid user:@メンバー` | 登録済みの版を表示。確認済みの名前はIDで再照会 | チャンネル内 |
| `/whois mcid:名前` | 大文字小文字を区別せず両版から完全一致検索。`edition` で絞り込み可能 | チャンネル内 |
| `/unregister edition:BE` | 自分のBEだけ解除。版を省略すると両版を解除 | 本人 |
| `/admin_unregister user:@メンバー` | サーバー管理権限を持つ人が指定ユーザーの登録を解除。版指定も可能 | 実行者 |

- 同じ版で2度 `/register` して `/edit` と `/unregister` の案内が出るか確認します。別の版は追加できます。
- テストに協力してくれる人の登録済みIDを指定すると、その登録者が表示されます。失敗した編集の後は `/mcid` で元の登録が残っていることを確認します。
- `/whois` は保存済みの名前だけを検索します。改名したときは先に `/mcid` を使います。未確認のBEには「(未確認)」が付きます。同じ名前の `/edit` では未確認のままで、別の名前を入力すると新しく照会します。
- 管理者以外では `/admin_unregister` が使えないことを確認します。解除テストは自分のテストデータか、協力者の同意を得たデータで行ってください。

## よくあるエラー

| 症状 | 対処 |
| --- | --- |
| `npm` が見つからない、スクリプト実行が禁止される | Node.jsを入れた後はターミナルを開き直し、PowerShellでは `npm.cmd` を使います。 |
| `package.json` がない | ZIPを展開し、`src` と `package.json` が並ぶフォルダーで実行します。 |
| Cloudflareのアカウントが複数ある | `npx.cmd wrangler whoami` を確認して、PowerShellで `$env:CLOUDFLARE_ACCOUNT_ID="使うアカウントID"` を指定します。 |
| DiscordでURLを保存できない | URL末尾の `/interactions`、同一アプリのPublic Key、Workerの公開状態を確認します。公開鍵を直すには `npx.cmd wrangler secret put DISCORD_PUBLIC_KEY` を実行します。 |
| コマンド登録が401、403、404 | 同じアプリのトークンとApplication ID、招待先のサーバーID、Guild Install のスコープを確認します。 |
| コマンドが出ない | テスト先サーバーと権限「アプリコマンドを使う」を確認します。グローバル登録は反映まで待ってDiscordを再読み込みします。 |
| `no such table`、処理に失敗 | `database_id` と `DB` のバインドを確認し、`npm.cmd run db:remote` を実行します。`db:local` はPC内のDB専用です。 |
| APIの確認失敗、429 | 時間を置いて再試行します。日次上限は日本時間の午前9時にリセットされます。`/mcid` は保存名に戻り、`/whois` は外部APIなしで動作します。 |
| Botがオフライン表示 | このBotは常時接続しません。実際のスラッシュコマンドへの応答で判断します。 |
| トークンを公開してしまった | DiscordのBot画面で直ちに再発行し、ローカルの値を更新します。 |

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| [src/index.ts](src/index.ts) | Ed25519署名検証、PING応答、再送対策、遅延応答、結果の送信 |
| [src/commands.ts](src/commands.ts) | 6コマンド、権限チェック、D1の登録・検索・解除 |
| [src/profiles.ts](src/profiles.ts) | `lookupProfile` にAPI通信を集約。タイムアウト、キャッシュ、利用上限 |
| [src/model.ts](src/model.ts) | 共通の型と入力チェック |
| [migrations/0001_init.sql](migrations/0001_init.sql) | D1のテーブル、一意制約、検索用インデックス |
| [scripts/setup.mjs](scripts/setup.mjs) | Cloudflareの初期設定・公開 |
| [scripts/register-commands.mjs](scripts/register-commands.mjs) | Discordへのスラッシュコマンド登録 |
| [tests/bot.test.mjs](tests/bot.test.mjs) | 署名、DB、権限、外部API異常などの自動テスト |
| [wrangler.toml](wrangler.toml) | WorkerとD1の設定 |
| [package.json](package.json)・[package-lock.json](package-lock.json)・[tsconfig.json](tsconfig.json) | 実行コマンド、依存関係、TypeScriptの設定 |
| [.env.example](.env.example)・[.gitignore](.gitignore) | ローカル設定のひな形とGitへの混入防止 |

## 運用上のメモ

- Discordからの署名をWeb Cryptoで検証し、コマンドには先に遅延応答を返します。`ctx.waitUntil` 内で処理し、Discordの元の応答を編集します。ユーザーへのメンション通知は抑制しています。
- JEはUUID、BEは文字列のXUIDを保存します。BEで未確認の場合は `unverified:` と小文字化した入力を結合します。入力時にBEの一方が未確認なら、同じ版の同名登録も拒否します。別のサーバーとは独立しています。
- APIのタイムアウトは6秒。成功を60秒、該当なしを15秒キャッシュします。D1を共有するBot全体で10秒10件、UTCの1日あたりJE 5,000件・BE 1,000件までに制限します。通信元IPを共有するほかの利用者によって、これより早く429が返ることもあります。
- 解除は登録テーブルからの削除です。過去にチャンネルへ投稿された検索結果は残ります。短期キャッシュと再送防止用IDは期限後、次の処理時に整理します。サーバー脱退時の自動削除は行いません。

### 公式資料

[Discordの署名検証](https://docs.discord.com/developers/interactions/overview) ・ [遅延応答](https://docs.discord.com/developers/interactions/receiving-and-responding) ・ [コマンド](https://docs.discord.com/developers/interactions/application-commands) ・ [Cloudflare D1](https://developers.cloudflare.com/d1/get-started/) ・ [Workers TypeScript](https://developers.cloudflare.com/workers/languages/typescript/) ・ [MCProfiles API](https://mcprofiles.me/docs)
