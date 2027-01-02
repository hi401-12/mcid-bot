const api = "https://discord.com/api/v10";
export class Problem extends Error {
  status:number;
  constructor(status:number,message:string){ super(message); this.status=status; }
}
// 1回の画面操作で待つ時間を制限し、制限を受けたAPIだけを再試行する。
export function discordClient() {
  let remainingMs=12000;
  return async (path:string, authorization:string, body?:URLSearchParams|string, method=body?"POST":"GET", minRetryMs=0) => {
    const headers = new Headers();
    if (authorization) headers.set("Authorization",authorization);
    if (typeof body==="string") headers.set("Content-Type","application/json");
    for(let attempt=0;;attempt++){
      const res=await fetch(api+path,{method,headers,body,redirect:"manual",signal:AbortSignal.timeout(8000)});
      if(res.status!==429) return res;
      const info=await res.json<{retry_after?:number}>().catch(()=>null);
      const seconds=Math.max(...[Number(res.headers.get("Retry-After")),Number(info?.retry_after)]
        .filter(n=>Number.isFinite(n)&&n>0),0);
      const delay=Math.max(minRetryMs,Math.ceil(seconds*1000)+150);
      if(!seconds || attempt>=2 || delay>remainingMs || body instanceof URLSearchParams) {
        const wait=seconds ? `${Math.ceil(seconds)}秒以上` : "しばらく";
        throw new Problem(429,`Discordのアクセス制限中です（HTTP 429）。${wait}待ってから、もう一度操作してください。`);
      }
      remainingMs-=delay;
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
  };
}
