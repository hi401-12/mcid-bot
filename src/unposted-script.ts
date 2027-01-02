import { ROLE_INTERVAL_MS } from "./unposted.ts";

// 実行中のみ、同じ画面で次のページ・次の対象者を処理する。確認から付与には自動で進まない。
export const unpostedScript=`
{
  const form=document.getElementById('unposted');
  const field=form.querySelector('fieldset');
  const byId=id=>document.getElementById(id);
  const grant=byId('grant'), progress=byId('progress'), result=byId('result');
  let ticket='',busy=false;
  function reset(){
    ticket='';
    grant.hidden=result.hidden=true;
    byId('people').replaceChildren();
    progress.className='';
    progress.textContent='条件を選んだら「対象者を確認」を押してください。';
  }
  function syncIgnore(){
    for(const box of form.querySelectorAll('[name="ignore"]')){
      box.disabled=box.value===form.elements.role.value;
      if(box.disabled)box.checked=false;
    }
  }
  syncIgnore();
  form.addEventListener('change',()=>{syncIgnore();reset()});
  async function send(action,params){
    const res=await fetch(location.pathname+'/'+action,{method:'POST',body:params,redirect:'error'});
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'処理を続けられませんでした。');
    ticket=data.ticket;
    return data;
  }
  async function run(apply){
    if(busy||(apply&&!ticket))return;
    const params=new URLSearchParams(new FormData(form));
    const csrf=params.get('csrf');
    busy=field.disabled=grant.disabled=true;
    const msg=apply?'付与中です（1人あたり${ROLE_INTERVAL_MS/1000}秒以上）。画面を閉じずにお待ちください。':'メンバーと投稿履歴を確認しています。';
    if(!apply)reset();
    progress.textContent=msg;
    let done=0;
    try{
      if(!apply){
        let data=await send('preview',params);
        while(data.phase==='members'||data.phase==='history'){
          progress.textContent=msg+' メンバー '+data.members+'人・履歴 '+data.messages+'件';
          data=await send('scan',new URLSearchParams({csrf,ticket}));
        }
        if(data.phase!=='review')throw Error('確認できませんでした。');
        const role=form.elements.role.selectedOptions[0].textContent;
        const channel=form.elements.channel.selectedOptions[0].textContent;
        progress.textContent=channel+'　→　'+role;
        byId('summary').textContent='付与対象 '+data.total+'人';
        byId('counts').textContent='確認したメンバー '+data.members+'人 ｜ 履歴 '+data.messages+'件 ｜ 除外 '+data.excluded+'人 ｜ 付与済み '+data.already+'人';
        byId('empty-history').hidden=data.messages!==0;
        const list=byId('people');
        for(const [id,name] of data.people){
          const li=document.createElement('li');
          li.textContent=name+' ('+id+')';
          list.append(li);
        }
        result.hidden=false;
        grant.hidden=!data.total;
        grant.textContent=data.total+'人にロールを付与';
      }else{
        grant.hidden=true;
        do{
          const data=await send('apply',new URLSearchParams({csrf,ticket,confirm:'yes'}));
          done=data.granted;
          if(data.phase==='done'){
            progress.className=data.stop?'warn':'notice';
            progress.textContent=(data.stop?'途中で停止しました。':'処理が完了しました。')+' 付与 '+done+'人・対象外 '+data.skipped+'人・失敗 '+data.failed+'人・未処理 '+(data.total-done-data.skipped-data.failed)+'人。'+(data.stop?' '+data.failures.join('、')+' '+data.stop:'');
            result.hidden=true;
            break;
          }
          if(data.phase!=='granting'||!ticket)throw Error('対象者を再確認してください。');
          progress.textContent=msg+' '+(done+data.skipped)+' / '+data.total+'人';
        }while(ticket);
      }
    }catch(e){
      reset();
      progress.className='warn';
      progress.textContent=(apply?'付与を停止しました。完了を確認できたのは'+done+'人です。再実行前に対象者を再確認してください。 ':'')+
        (e instanceof TypeError||e instanceof SyntaxError?'通信に失敗しました。画面を開き直してください。':e.message);
    }finally{busy=field.disabled=grant.disabled=false;}
  }
  form.addEventListener('submit',event=>{event.preventDefault();run(false)});
  grant.addEventListener('click',()=>run(true));
}
`;
