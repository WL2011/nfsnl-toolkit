const fs=require('fs'),vm=require('vm');const ctx={console,Math,Date,JSON};ctx.self=ctx;vm.createContext(ctx);
for(const f of ['assets/se-route.js','assets/se-prformula.js'])vm.runInContext(fs.readFileSync(f,'utf8')+'\n;this.SERoute=typeof SERoute!=="undefined"?SERoute:this.SERoute;this.NFSNLPR=typeof NFSNLPR!=="undefined"?NFSNLPR:this.NFSNLPR;',ctx);
const R=ctx.SERoute,I=R._internal;
const s=JSON.parse(fs.readFileSync('data/seplan/ev/vault_proving_hellcat_vault_proving_hellcat_v1.json'));const e=s.event;
const idx=JSON.parse(fs.readFileSync('data/seplan/index.json'));const nm=id=>String(idx.names[id]||id).replace(/^限时\s*/,'');
const gate=e.gates.at(-1),cs=s.curves[gate.ck],STAR=gate.star;
const pr=st=>ctx.NFSNLPR.prOf(e.cid,st.map(x=>Math.max(1,Math.floor(x-1e-3))));
const L=e.stock.map(id=>I.chain(s.nodes,id,e.currency));
const T=['电机','涡轮','变速箱','车轮','电控单元','氮气'],Cc=['','灰','绿','蓝','紫','金','黑'];
const M=(p,k)=>'LTS_MATERIAL_'+(k==='kit'?'CONV_':'')+(p*5+(k==='frag'?1:k==='comp'?2:1));
// current state: [level index, filled slot indexes]
const cur=[[4,[0,1,2]],[6,[0,1]],[4,[1]],[3,[0,1]],[4,[0]],[4,[]]];
const inv={[M(0,'comp')]:1,[M(0,'frag')]:1,[M(3,'frag')]:2};
// drops still to come: day 5 races 11-16
const codes={1:'frag',2:'comp',10:'kit'};const left=[101,26,24,105,21,103];
for(const c of left){const p=(c%10)-1,k=codes[Math.floor(c/10)];inv[M(p,k)]=(inv[M(p,k)]||0)+1;}
console.log('有的（库存+剩余掉落）:',Object.entries(inv).map(([k,v])=>nm(k)+'×'+v).join('、'));
const mk=a=>a.reduce((m,i)=>m|1<<i,0);
const curS=cur.map(([lv,sl],i)=>I.stateOf(L[i],lv,mk(sl)));
const axisOf=L.map(l=>['Speed','Acceleration','Nitro'].indexOf(l[0].attr));
const stats=vals=>[0,1,2].map(j=>R.project(cs[j],vals.reduce((a,v,i)=>a+(axisOf[i]===j?v:0),0)));
console.log('现在 PR',pr(stats(curS.map(x=>x.value))),'目标',gate.wall,'@',STAR+'★');
// candidates per part: every state >= current, reachable at this star
const cand=L.map((l,i)=>{const [clv,csl]=cur[i],cm=mk(csl),out=[];
  for(let lv=clv;lv<l.length;lv++){ if(lv>clv&&!(l[lv-1].canUp&&STAR>=l[lv-1].star))break;
    const n=l[lv].slots.length;for(let m=0;m<(1<<n);m++){ if(lv===clv&&(m&cm)!==cm)continue;
      const st=I.stateOf(l,lv,m);const need={};let cost=0,cnt=0;
      for(const k of new Set([...Object.keys(st.req),...Object.keys(curS[i].req)])){const d=(st.req[k]||0)-(curS[i].req[k]||0);const b=Math.max(0,d-(inv[k]||0));if(b){need[k]=b;cost+=b*e.prices[k];cnt+=b;}}
      out.push({lv,m,v:st.value,cost,cnt,need,id:l[lv].id,n});}}
  out.sort((a,b)=>a.cost-b.cost||a.cnt-b.cnt||b.v-a.v);const k=[];let mx=-1;for(const c of out)if(c.v>mx+1e-9){k.push(c);mx=c.v;}return k;});
let best=null;
const rec=(i,pick)=>{if(i===6){const c=pick.reduce((a,x)=>a+x.cost,0),n=pick.reduce((a,x)=>a+x.cnt,0);if(best&&(c>best.c||(c===best.c&&n>=best.n)))return;const p=pr(stats(pick.map(x=>x.v)));if(p>=gate.wall)best={c,n,p,pick:pick.slice()};return;}
  for(const x of cand[i]){pick.push(x);rec(i+1,pick);pick.pop();}};
rec(0,[]);
console.log('最便宜：商店',best.c,'共',best.n,'个，PR',best.p);
best.pick.forEach((x,i)=>{const sl=L[i][x.lv].slots;console.log(' ',T[i],Cc[s.nodes[x.id].rarity]+s.nodes[x.id].q+'★',sl.filter(z=>x.m&1<<z.i).length+'/'+sl.length,'买:',Object.entries(x.need).map(([k,v])=>nm(k)+'×'+v).join('、')||'无');});
// also: cheapest if everything bought were the same count, show top 5 alternatives
const free=cand.map(c=>c.filter(x=>x.cost===0));
let top=null;const r2=(i,p)=>{if(i===6){const v=pr(stats(p.map(x=>x.v)));if(!top||v>top.v)top={v,p:p.slice()};return;}for(const x of free[i]){p.push(x);r2(i+1,p);p.pop();}};r2(0,[]);
console.log('不花钱最高 PR',top.v);
const show=pick=>pick.forEach((x,i)=>{const l=L[i][x.lv];const f=l.slots.filter(z=>x.m&1<<z.i).map(z=>nm(z.m));console.log(' ',T[i],Cc[s.nodes[x.id].rarity]+s.nodes[x.id].q+'★','装:',f.join(',')||'空','/',l.slots.length);});
show(top.p);console.log('--723 方案');show(best.pick);
for(const w of [724,726,730]){let b=null;const r3=(i,p)=>{if(i===6){const c=p.reduce((a,x)=>a+x.cost,0),n=p.reduce((a,x)=>a+x.cnt,0);if(b&&(c>b.c||(c===b.c&&n>=b.n)))return;const v=pr(stats(p.map(x=>x.v)));if(v>=w)b={c,n,v,p:p.slice()};return;}for(const x of cand[i]){p.push(x);r3(i+1,p);p.pop();}};r3(0,[]);
console.log('== 至少',w,'：商店',b.c,'PR',b.v,'买:',b.p.flatMap(x=>Object.entries(x.need).map(([k,v])=>nm(k)+'×'+v)).join('、'));}
