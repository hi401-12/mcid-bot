export const styles=`
:root{color-scheme:light;--ink:#162e38;--soft:#506571;--line:#dce6e5;--green:#06745f;--panel:#fff;font:16px/1.6 system-ui,"Yu Gothic UI","Hiragino Sans",sans-serif;color:var(--ink);background:#f5f8f7}
*{box-sizing:border-box}
body{margin:0;min-height:100svh;display:flex;flex-direction:column}
header{background:#fff;border-bottom:1px solid var(--line)}
nav,main,footer{width:min(1080px,91%);margin-inline:auto}
nav,footer,.title,.brand,.sync,.guild,.metrics,.pager,.filters{display:flex;align-items:center;gap:16px}
nav,footer,.sync{justify-content:space-between}
nav{height:78px}main{flex:1;padding:54px 0}main:has(.hero){display:grid;align-items:center}
footer{padding:24px 0;border-top:1px solid var(--line);font-size:13px;color:var(--soft)}footer span:first-child{font-weight:750}
a{text-decoration:none;color:var(--green);font-weight:650}
a:hover{text-decoration:underline}
.brand{color:var(--ink);font-size:21px;letter-spacing:-.7px;font-weight:850;gap:10px}
.back,.muted,small,.labels,.tag,.id,.pager{font-size:14px;color:var(--soft)}
.tag{font-size:12px;letter-spacing:.06em;font-weight:700}
small{display:block;margin-top:6px}
h1,h2,p{margin:0 0 16px}
h1{font-size:clamp(25px,3.3vw,36px);line-height:1.35;letter-spacing:-.02em;overflow-wrap:anywhere}
h2{font-size:21px}p{color:var(--soft);line-height:1.9}
button,input,select,.btn{font:inherit;font-size:15px;border:1px solid #c7d6d6;border-radius:10px;padding:10px 16px;min-height:44px;color:var(--ink);background:white;max-width:100%}
input,select{min-width:0}input{width:100%}
a:focus-visible,button:focus-visible,input:focus,select:focus{outline:3px solid #58bfae;outline-offset:3px}
button,.btn{font-weight:700;cursor:pointer;transition:background .16s}
button:hover{background:#edf6f4}button:disabled{cursor:progress;opacity:.65}
.btn,.danger{display:inline-flex;align-items:center;justify-content:center;gap:10px;background:var(--green);color:white;border:0}
.btn:hover{background:#035348;text-decoration:none}
.hero,.panel,.sync,.metrics,.guild{background:white;border:1px solid var(--line);border-radius:20px}
.hero{display:grid;grid-template-columns:1.07fr 1fr;overflow:hidden;box-shadow:0 16px 48px #29483e09;border-radius:30px}
.intro{padding:clamp(28px,5vw,68px);align-self:center}
.eyebrow{font-size:12px;letter-spacing:.16em;color:var(--green);font-weight:800;margin-bottom:16px}
.intro h1{font-size:clamp(34px,4vw,52px);font-weight:850;line-height:1.28;letter-spacing:-.045em;margin-bottom:24px}
.intro p{font-size:15px;margin-bottom:30px}.intro small{font-size:12px;margin-top:16px}
.login{background:#5561de;border-radius:12px;font-size:16px;gap:13px;padding:16px 21px}
.login:hover{background:#404dc9}.login svg:last-child{margin-left:20px}
.scene{display:grid;place-items:center;background:radial-gradient(#ffffff80 1px,transparent 1.5px) 0 0/20px 20px,linear-gradient(155deg,#a8e4ef,#def8dd);overflow:hidden}
.art{width:98%;height:auto;max-height:510px;filter:drop-shadow(0 10px 5px #4877750c)}
.panel{padding:28px}#filter{max-width:470px;margin:12px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px;margin-top:20px}
.guild{padding:22px;color:var(--ink);font-size:17px}
.guild:hover{border-color:var(--green);box-shadow:0 6px 18px #1a87700c;text-decoration:none}
.guild svg{margin-left:auto;flex-shrink:0}.guild small{font-size:13px;font-weight:450}
.guild div,.row strong,dialog strong{overflow-wrap:anywhere}
.icon{width:50px;height:50px;flex:none;border-radius:16px;display:grid;place-items:center;background:#daf3ea;color:#096b59;object-fit:cover;font-weight:800;font-size:20px}
.title{margin:22px 0 28px}.title h1{margin:0}
.metrics,.sync{margin:18px 0;padding:23px 28px}
.metrics{gap:0;display:grid;grid-template-columns:repeat(4,1fr);color:var(--soft);font-size:14px}
.metrics>div+div{padding-left:26px;border-left:1px solid var(--line)}
.metrics b{font-size:32px;color:var(--ink)}.metrics small{margin:0}
.sync{background:#e5f6f0;border-color:#c9e9dd}.sync small{margin:2px 0 0}
.filters{margin:10px 0 22px;gap:10px;flex-wrap:wrap}
.filters input{flex:1 1 220px}.filters button{padding-inline:23px}
.row{display:grid;align-items:center;grid-template-columns:1.15fr .42fr 1.15fr .62fr 58px;gap:14px;padding:14px 0;border-bottom:1px solid var(--line);font-size:15px}
.labels{font-weight:600;font-size:13px}.pill{justify-self:start;font-size:13px;font-weight:800;padding:3px 10px;border-radius:7px}
.JE{background:#dff2e7;color:#13724a}.BE{background:#e7edff;color:#384eaf}
.good,.warn{font-size:14px;font-weight:600}.good{color:var(--green)}.warn{color:#9e5708}
.id{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.remove{font-size:14px;color:#af3546;background:#fff6f5;border:0;padding:8px 12px;min-height:36px}
.remove:hover{background:#f9e2e0}.danger,.danger:hover{background:#b4253e}
.pager{justify-content:center;padding:18px}.records>small{font-size:12px}
.notice{background:#daf5ea;color:#0f6654;border-radius:12px;padding:13px 18px}
.empty{text-align:center;padding:28px 0}
dialog{width:min(92%,440px);color:var(--ink);border:none;border-radius:18px;padding:26px}dialog::backdrop{background:#10262f70}
dialog p{font-size:14px;margin:14px 0 22px;overflow-wrap:anywhere}dialog form{text-align:right}
[hidden]{display:none!important}
.setup{display:grid;grid-template-columns:1fr 1fr;gap:28px;align-items:start}
.setup>div{min-width:0}.setup select{display:block;width:100%;margin:6px 0 18px}
.setup label{display:block;font-size:14px;font-weight:650}.setup details{border-top:1px solid var(--line);margin-top:24px;padding-top:16px}
.setup summary{cursor:pointer;color:#a33145;margin-bottom:12px}.setup input{width:auto;min-height:auto}
.setup .danger{margin-top:15px}.channel{display:inline-block;overflow-wrap:anywhere;margin-bottom:12px}
.mock{padding:24px;border-radius:16px;background:#262933;color:white}
.mock h2{margin:18px 0 6px}.mock p,.mock small{color:#d4d8e6}.mock p{font-size:14px}.mock small{font-size:13px}
.mock>div{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:8px}
.mock span{padding:7px 12px;background:#515663;border-radius:7px;font-weight:650;font-size:14px}
.mock .s1{background:#5260df}.mock .s3{background:#14784f}.mock .s4{background:#b6384e}
.mock small:last-child{margin-top:18px}
.roles{align-items:start}.roles fieldset{padding:0;margin:0;border:0;min-width:0}
.roles legend{font-weight:750;font-size:21px;margin-bottom:18px;padding:0}
.roles strong{font-size:15px}.roles select{margin-bottom:20px}
.ignore-list,#people{max-height:225px;overflow:auto;margin:12px 0 22px;padding:6px;border:1px solid var(--line);border-radius:12px}
.ignore-list label{display:flex;align-items:center;gap:9px;cursor:pointer;padding:6px;border-radius:7px;overflow-wrap:anywhere;font-weight:500}
.ignore-list label:hover{background:#edf6f4}.ignore-list input{width:17px;height:17px;flex:none;accent-color:var(--green)}
#people{list-style:none;font-size:14px}#people:empty{display:none}#people li{padding:7px;overflow-wrap:anywhere}
#people li+li{border-top:1px solid var(--line)}#progress{overflow-wrap:anywhere}
.roles .btn{width:100%;margin-bottom:6px}.role-help{font-size:14px;margin-top:20px}
@media(max-width:780px){
 .roles .panel{width:100%}.roles{gap:15px}
 .setup{grid-template-columns:1fr}.mock{padding:16px}.mock span{font-size:12px;padding:7px}
 .sync a.btn{margin-top:14px;width:100%}
 nav{height:66px}main{padding:28px 0}.tag{font-size:10px}.hero{grid-template-columns:1fr;max-width:530px;margin:auto;border-radius:22px}
 .scene{grid-row:1;height:210px}.art{height:216px;width:auto}.intro{padding:28px 25px}.intro p{font-size:14px;margin-bottom:22px}.intro h1{margin-bottom:13px}.intro small{text-align:center}.login{width:100%}
 .metrics{grid-template-columns:1fr 1fr;row-gap:16px;padding:18px}.metrics>div:nth-child(3){border:0;padding:0}.metrics b{font-size:26px}
 .sync{display:block;padding:18px}.sync button{width:100%;margin-top:15px}.panel{padding:18px}.filters input{flex-basis:100%}
 .filters{font-size:13px}.filters select{flex:1}.labels{display:none}.row:not(.labels){grid-template-columns:1fr auto auto;gap:7px 10px}.row strong{grid-column:1/3}.row .id{grid-column:1/3;font-size:13px}.row .pill{grid-row:1;grid-column:3;justify-self:end}.row form{grid-column:3;grid-row:2/4;justify-self:end}.row .good,.row .warn{grid-column:1/3;font-size:13px}
 footer{font-size:11px}.title{gap:12px}.icon{width:44px;height:44px}
}
`;
