export type Edition = "JE" | "BE";
export type Profile = { mc_id: string; mc_name: string; verified: 0 | 1 };
export type Registration = Profile & {
  guild_id: string; discord_id: string; edition: Edition; revision: string;
};
export type Interaction = {
  id: string; application_id: string; token: string; type: number;
  guild_id?: string; channel_id?: string; message?: { id:string };
  member?: { user?: { id: string }; permissions?: string };
  data?: {
    name?: string; options?: { name: string; value: string }[];
    custom_id?:string; component_type?:number;
    components?:{type:number;component?:{type:number;custom_id:string;value?:string;values?:string[]}}[];
  };
};
// サーバー管理（32）または管理者（8）
export function canManageGuild(permissions?: string): boolean {
  return !!permissions && /^\d+$/.test(permissions) && (BigInt(permissions) & (32n | 8n)) !== 0n;
}
export const failure = "確認に失敗しました。しばらくしてからもう一度試してください。";
export function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 64
    && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
}
export const nameKey = (name: string) => name.toLowerCase();
