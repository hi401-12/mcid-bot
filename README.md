# mcid-bot

Discordサーバーの中で、メンバーが自分のMinecraft ID（MCID）を登録して検索できるBotです。Java版（JE）と統合版（BE）を各1件、サーバーごとに登録できます。Minecraftサーバーとの接続や、PCのつけっぱなしは不要です。

**データ提供: [mcprofiles.me](https://mcprofiles.me/docs)**

> 登録の返信は本人だけに届きます。登録した名前とDiscordアカウントの対応は、同じサーバーのメンバーが検索できます。「確認済み」はAPIでアカウントが見つかったという意味です。登録者がそのアカウントを所有しているかどうかは確認できません。

## Webダッシュボード

[サーバー管理画面を開く](https://mcid-bot.mcidlink.workers.dev/)

1. **Discordでログイン** を押し、参加サーバー一覧へのアクセスを許可します。管理権限のあるサーバーだけが表示されます。
2. 対象サーバーを選択します。未導入なら招待ボタンから追加し、画面に戻って「再確認」を押します。
3. 「コマンドを登録」または「コマンドを更新」で、このサーバーの7コマンドを同期できます。ほかのサーバーと、同名でないコマンドには影響しません。サーバーIDやBotトークンを画面に入力する必要はありません。
4. MCIDまたはDiscord IDで検索できます。JE/BEを選ぶと版別に絞れます。「解除」は確認画面で選択内容を確認した後、指定した1件だけを削除します。

コマンドの同期では、未登録のものを先に追加し、説明や選択肢、権限などに変更があるものだけを更新します。Discordの短いアクセス制限は自動で待って再試行します（同じリクエストは再試行2回まで、1操作の待機は合計12秒まで）。

### 未投稿者に手動でロールを付ける

たとえば「自己紹介」に投稿していない人だけに「自己紹介待ち」を付け、先生と運営メンバーを対象から外せます。MCIDを登録していない人も含め、Discordのサーバーメンバー全員から調べます。

1. サーバーの管理画面で「未投稿者へのロール付与」を開きます。
2. 確認するチャンネルと付与するロールを1つずつ選びます。除外ロールは複数選べます。どれか1つでも持っている人は対象外です。
3. 「対象者を確認」を押します。人数と名前を確認してください。ここで選択条件がサーバーごとに保存されます。ロールはまだ付きません。
4. 「○人にロールを付与」を押したときだけ実行します。実行中は画面を開いたままにします。条件を変更した場合や10分経過後は、もう一度対象者を確認してください。
5. 結果に付与・対象外・失敗・未処理の人数が表示されます。中断したときは再確認すると、付与済みの人は外れます。後から投稿した人のロールを自動で外す機能や定期実行はありません。

**事前設定**

- [Discord Developer Portal](https://discord.com/developers/applications) で該当アプリの「Bot」→「Privileged Gateway Intents」→「Server Members Intent」を有効にします。本文による判定は行わないため、Message Content Intent は不要です。
- Bot に「ロールの管理」と、対象チャンネルでの「チャンネルを見る」「メッセージ履歴を読む」を許可します。Botの最上位ロールを付与ロールより上に置きます。
- 操作者はサーバー所有者、またはサーバーとロールの両方を管理できる人です。所有者以外は、自分のロール順位とチャンネル権限を確認するため、画面の案内に沿って Discord で追加認可（`guilds.members.read`）を行います。
- 付与先にはBotと操作者が扱える通常のロールを選びます。全員用のロール、連携サービスが管理するロール、管理者・サーバー管理・ロール管理権限を含むロールは選べません。

**判定の範囲**

- テキストまたはアナウンスチャンネル本体の全履歴から、通常投稿と返信の投稿者を確認します。画像だけの投稿も含みます。削除済みの投稿、スレッドの発言、リアクション、Webhook、参加通知は数えません。
- Bot、参加審査中、付与済み、除外ロール所持者は対象外です。履歴を読めない場合や途中で取得に失敗した場合は処理を止めます。空のチャンネルでは対象者が多くなるため、付与前に件数を確認してください。
- 付与は1人ずつ、最低1.2秒の間隔を空けて行います。100人なら待ち時間だけで約2分かかります。進捗は最大6人ごとに更新されます。各回の開始時に新しい投稿と権限を再確認し、各メンバーのロールも待機後に再取得します。処理中の投稿やロール変更との時間差は生じます。
- HTTP 429 の場合は、Discord が指定した時間以上待って再試行します。付与の再試行も最低1.2秒空けます。再試行は各通信につき最大2回で、再試行の待ち時間が1回の処理で合計12秒を超える場合や待ち時間が不明な場合は停止します。案内に従って時間を空けてから対象者を再確認してください。
- D1に設定用の `unposted_settings` と作業用の `unposted_runs` を自動作成します。投稿本文は保存しません。作業用データには対象者の表示名とIDを含みます。処理完了時に削除し、途中で閉じた場合も10分で失効し、次にこの機能を開くか確認を開始したときに整理します。

### 登録パネルを使う

1. [ダッシュボード](https://mcid-bot.mcidlink.workers.dev/)でサーバーを選び、「MCID登録パネル」の「パネルを管理」を開きます。
2. テキストチャンネルまたはアナウンスチャンネルを選んで「パネルを設置」を押します。Botには設置先で「チャンネルを見る」「メッセージを送信」の権限が必要です。
3. 「設置済み」になったらチャンネル名を押すと、Discordのメッセージを開けます。パネルはサーバーごとに1枚です。スラッシュコマンドの再登録は不要です。

ボタンからの操作結果は本人だけに表示されます。登録した名前はサーバー内で検索できます。公開の検索には従来どおり `/mcid` と `/whois` を使用できます。

| ボタン | 操作 |
| --- | --- |
| Java版を登録 | Minecraftのユーザー名を入力して送信します。 |
| 統合版を登録 | スペースも含めてゲーマータグを入力します。Geyserに記録がないときは「未確認」で登録します。 |
| 自分の登録を確認 | 自分のJE・BEの登録を確認します。確認済みの名前は改名もチェックします。 |
| 変更 | 登録済みの版を選んで新しい名前を送信します。 |
| 解除 | Java版・統合版・両方のいずれかを選びます。送信した時点で解除されます。 |

「パネルを更新」は同じメッセージを編集します。移動は「パネルの削除・移動」で確認にチェックして削除した後、設置し直してください。パネルの削除でMCIDは消えません。Discord側でメッセージを削除した場合は「パネルを更新」を押すと、削除済みの設置情報が解除されます。

### Bot所有者が初回だけ行う設定

すでにWorkerとD1が稼働していれば、下のWindows向けセットアップは不要です。

- Discord Developer Portal → OAuth2 → Redirects に `https://mcid-bot.mcidlink.workers.dev/auth/callback` を追加して保存します。Interactions Endpoint URL の末尾は引き続き `/interactions` です。
- Cloudflare → Workers & Pages → mcid-bot → Settings → Runtime variables and secrets で、本番用のSecretとして `DISCORD_BOT_TOKEN` にこのアプリのBotトークンを設定します。チャットやリポジトリに貼らないでください。既存の `DISCORD_PUBLIC_KEY` と D1 の `DB` は維持します。
- 別のWorkerに設置する場合は環境変数 `DASHBOARD_ORIGIN` に公開元（例 `https://mcid-bot.example.workers.dev`、末尾のスラッシュなし）を設定し、DiscordのRedirectsにも同じ公開元と `/auth/callback` を設定してください。環境変数をダッシュボードから設定した場合は、CLIで再公開する際に `npm.cmd run deploy -- --keep-vars` を使います。
- OAuth2の認可コードフローで、S256 PKCEとstateを使用します。通常はClient Secret不要です。トークン交換でアプリ側の認証が必要な場合のみ、追加のSecret `DISCORD_CLIENT_SECRET` に対応しています。閲覧用の認証情報は最大30分、暗号化されたHttpOnly Cookieに保持します。ログアウトでブラウザから削除します。Botトークンを再発行した場合はWorkerのSecretを更新し、再ログインしてください。
- 「管理者による初期設定が必要です」と出たら本番用Secretの設定を確認します。ログイン時にリダイレクト先のエラーが出る場合は、Discordに登録したURLとの完全一致を確認します。サーバーが出ない場合は、Discordでログインしたアカウントと「サーバー管理」権限を確認します。
- 既存のコマンド機能はダッシュボードのログイン設定がなくても利用できます。Discordから取得する権限は操作のたびに検証します。サーバーに対するコマンド取得権限がない場合、登録一覧を表示しません。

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

7件の「登録完了」が出たら、Discordの対象サーバーで `/` を入力してください。PCから登録するだけなら、Botトークンを使うのは登録時のみです。登録が済んだら `.env` のトークン欄を空にしてもBotは動きます。Webダッシュボードを使う場合は別途Workerに上記のSecretを設定します。

複数サーバーに導入する場合は `DISCORD_GUILD_ID=` を空にしてグローバル登録します。テスト用のサーバー登録とグローバル登録は別枠です。両方を同時に使うと同名のコマンドが残ることがあります。登録スクリプトは対象の範囲で同名のコマンドだけを作成・更新します。

## 使い方と動作確認

導入済みのサーバーに `/help` を追加する場合は、ダッシュボードでサーバーを選び、「コマンドを更新」を押します。表示が `7 / 7` になったら、Discordで `/help` を実行してください。

| コマンド例 | 確認する結果 | 返信を見る人 |
| --- | --- | --- |
| `/help` | コマンドの使い方と入力例を表示。サーバー管理権限があれば管理者用の案内も表示 | 本人 |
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
| 更新時に「送信元を確認できませんでした」「ログイン情報と画面が一致しません」と出る | 古いタブを閉じ、ダッシュボードのトップから対象サーバーを選び直して「コマンドを更新」を押します。成功すると `7 / 7` と表示されます。 |
| 「Discordのアクセス制限中です（HTTP 429）」と出る | 表示された秒数以上待ってからサーバー画面を開き、更新を1回押します。すでに反映されたコマンドは再送されません。 |
| コマンドが出ない | テスト先サーバーと権限「アプリコマンドを使う」を確認します。グローバル登録は反映まで待ってDiscordを再読み込みします。 |
| `no such table`、処理に失敗 | `database_id` と `DB` のバインドを確認し、`npm.cmd run db:remote` を実行します。`db:local` はPC内のDB専用です。 |
| APIの確認失敗、429 | 時間を置いて再試行します。日次上限は日本時間の午前9時にリセットされます。`/mcid` は保存名に戻り、`/whois` は外部APIなしで動作します。 |
| Botがオフライン表示 | このBotは常時接続しません。実際のスラッシュコマンドへの応答で判断します。 |
| トークンを公開してしまった | DiscordのBot画面で直ちに再発行し、ローカルの値を更新します。 |

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| [src/unposted.ts](src/unposted.ts)・[src/role-permissions.ts](src/role-permissions.ts) | 投稿履歴とメンバーの照合、権限判定、手動のロール付与 |
| [src/unposted-view.ts](src/unposted-view.ts)・[src/unposted-script.ts](src/unposted-script.ts) | 条件の選択、対象者の確認、進捗と結果の表示 |
| [tests/role-fixture.mjs](tests/role-fixture.mjs) | 実際のサーバーにアクセスせずにロール操作を検証するためのテストデータ |
| [src/panel.ts](src/panel.ts) | 登録パネル、モーダル、ボタンと入力内容の処理 |
| [src/panel-admin.ts](src/panel-admin.ts) | チャンネル選択、投稿の管理。初回のパネル管理画面表示時にD1へ `registration_panels` テーブルを自動作成 |
| [src/discord.ts](src/discord.ts) | ダッシュボードのDiscord API通信とアクセス制限時の再試行 |
| [src/dashboard.ts](src/dashboard.ts) | Discordログイン・権限判定・サーバー別のコマンド同期と登録管理 |
| [src/views.ts](src/views.ts)・[src/styles.ts](src/styles.ts) | ダッシュボードの画面、イラスト、スマホ対応 |
| [src/definitions.mjs](src/definitions.mjs) | ダッシュボードとPC登録スクリプトで共用するコマンド定義 |
| [tests/dashboard.test.mjs](tests/dashboard.test.mjs) | OAuth、サーバー分離、権限変更、解除のテスト |
| [register-server.cmd](register-server.cmd) | Windowsからサーバー限定のコマンドを手動登録 |
| [src/index.ts](src/index.ts) | Ed25519署名検証、PING応答、再送対策、遅延応答、結果の送信 |
| [src/help.ts](src/help.ts) | 本人だけに表示するコマンド一覧と入力例 |
| [src/commands.ts](src/commands.ts) | 登録・検索コマンド、権限チェック、D1の登録・検索・解除 |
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
