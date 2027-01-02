import assert from "node:assert/strict";
import { Response as Reply } from "miniflare";

export const member=(id,roles=[],bot=false)=>({user:{id:String(id),username:"user"+id,bot},roles});
export const message=(id,user,type=0)=>({id:String(id),channel_id:"44",type,author:{id:String(user)},content:"not stored"});
export function roleFixture(){
  const role=(id,name,position,permissions="0",managed=false)=>({id,name,position,permissions,managed});
  const state={
    roles:[role("333","@everyone",0,"66560"),role("50","<未投稿>",1),role("51","免除",2),
      role("52","先生",3),role("53","連携",1,"0",true),role("54","上位",10),role("55","管理",1,"8"),
      role("56","Bot",8,"268435456",true),role("57","担当者",4,"268435488"),role("58","上級",5)],
    channels:[{id:"44",type:0,name:"自己紹介",position:1,permission_overwrites:[]},
      {id:"45",type:2,name:"VC",position:2,permission_overwrites:[]}],
    bot:member(123,["56"],true),actor:member(200,["57"]),
    members:[member(1),member(2),member(3,["51"]),member(4,["52"]),member(5,["50"]),member(6,[],true),
      {...member(7),pending:true},member(8),member(9)],
    messages:[message(91,1),message(90,8,19),message(89,2,7),{...message(88,9),webhook_id:"100"}],
    writes:[],reads:[],fail:undefined
  };
  state.handle=async(request,path,u)=>{
    if(path==="/users/@me/guilds/111/member"){
      assert.equal(request.headers.get("Authorization"),"Bearer mock-user-token");
      return Reply.json(state.actor);
    }
    assert.equal(request.headers.get("Authorization"),"Bot mock-bot-token");
    if(path==="/users/@me")return Reply.json(state.bot.user);
    const fault=state.fail?.(request,path,u);
    if(fault)return fault;
    const local=path.replace(/^\/guilds\/(333|111)/,"");
    if(local==="/roles")return Reply.json(state.roles.map(r=>r.id==="333"?{...r,id:path.split("/")[2]}:r));
    if(local==="/channels")return Reply.json(state.channels);
    if(local==="/members/123")return Reply.json(state.bot);
    if(local==="/members"){
      state.reads.push(u.search);
      return Reply.json(state.members.filter(m=>BigInt(m.user.id)>BigInt(u.searchParams.get("after"))).slice(0,1000));
    }
    if(path==="/channels/44/messages"){
      state.reads.push(u.search);
      const before=u.searchParams.get("before");
      return Reply.json(state.messages.filter(m=>!before||BigInt(m.id)<BigInt(before)).slice(0,100));
    }
    const match=local.match(/^\/members\/(\d+)(?:\/roles\/(\d+))?$/);
    if(match){
      const m=state.members.find(m=>m.user.id===match[1]);
      if(!m)return Reply.json({},{status:404});
      if(!match[2])return Reply.json(m);
      assert.equal(request.method,"PUT");
      state.writes.push([match[1],match[2]]);
      m.roles.push(match[2]);
      return new Reply(null,{status:204});
    }
    throw Error("unexpected role request");
  };
  return state;
}
