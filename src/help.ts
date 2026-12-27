import { canManageGuild } from "./model.ts";

// 静的な案内なので、署名確認後にD1や外部APIを経由せず返信する。
export function helpResponse(permissions?: string): Response {
  const fields = [
    {
      name: "自分のMCIDを登録・変更する",
      value: [
        "`/register edition:JE mcid:Mikan_01`",
        "自分のMCIDを登録します。JE・BEは各1件までです。",
        "`/edit edition:BE mcid:Mikan Sky`",
        "登録済みの版の名前を変更します。"
      ].join("\n")
    },
    {
      name: "メンバーを検索する（チャンネルに公開）",
      value: [
        "`/mcid user:@メンバー`",
        "ユーザーを選ぶと、登録済みのMCIDを両版まとめて表示します。",
        "`/whois mcid:Mikan_01 edition:JE`",
        "MCIDから登録者を探します。大文字・小文字は区別しません。",
        "`edition` を省略すると両版を検索します。"
      ].join("\n")
    },
    {
      name: "自分の登録を解除する",
      value: "`/unregister edition:BE` で統合版だけを解除します。\n**`/unregister` だけで実行すると両版とも解除されます。**"
    }
  ];
  if (canManageGuild(permissions)) {
    fields.push({
      name: "サーバー管理者用",
      value: "`/admin_unregister user:@メンバー edition:JE`\n選んだメンバーの登録を解除します。**版を省略すると両版とも解除されます。**"
    });
  }
  fields.push({ name: "ヘルプ", value: "`/help` でこの一覧をもう一度表示します。" });
  return Response.json({
    type: 4,
    data: {
      flags: 64,
      allowed_mentions: { parse: [] },
      embeds: [{
        title: "MCID Bot ｜ コマンド一覧",
        color: 0x06745f,
        description: "`JE` はJava版、`BE` は統合版です。\n例の名前は自分のMCIDや検索したい名前に置き換えてください。\n登録パネルがある場合は、ボタンから登録・変更・解除・自分の登録確認ができます。ボタンの返信は自分だけに見えます。\n登録した名前はこのサーバー内で検索できます。",
        fields,
        footer: { text: "未確認 ＝ Geyserに記録がない統合版の名前 ｜ データ提供: mcprofiles.me" }
      }]
    }
  });
}
