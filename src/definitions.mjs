const edition = (required = false) => ({ type: 3, name: "edition", description: "JE（Java版）または BE（統合版）",
  required, choices: ["JE","BE"].map(value => ({ name: value, value })) });
const mcid = { type: 3, name: "mcid", description: "Minecraftのユーザー名またはゲーマータグ",
  required: true, min_length: 1, max_length: 64 };
const user = { type: 6, name: "user", description: "対象のDiscordユーザー", required: true };
export function definitions(global) {
  /** @type {[string, string, (typeof user | typeof mcid | ReturnType<typeof edition>)[]][]} */
  const entries = [
    ["register", "自分のMCIDを登録します。登録後はサーバー内で検索できます", [edition(true), mcid]],
    ["edit", "登録済みの自分のMCIDを変更します", [edition(true), mcid]],
    ["mcid", "指定したユーザーのMCIDを表示します（データ提供: mcprofiles.me）", [user]],
    ["whois", "保存済みのMCIDからDiscordユーザーを検索します（データ提供: mcprofiles.me）", [mcid, edition()]],
    ["unregister", "自分の登録を解除します。版を省略すると両方解除します", [edition()]],
    ["admin_unregister", "サーバー管理者が登録を解除します。版を省略すると両方解除します", [user, edition()]],
    ["help", "使えるコマンドの一覧と入力例を自分だけに表示します", []]
  ];
  return entries.map(([name, description, options]) => ({
    type: 1, name, description, options,
    ...(global ? { contexts: [0], integration_types: [0] } : {}),
    ...(name === "admin_unregister" ? { default_member_permissions: "32" } : {})
  }));
}

