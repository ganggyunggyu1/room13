// 13호실 자동 플레이 검증.
// 쓰는 법: node tools/playtest.mjs [--shots] [--serial]
// 헤드리스 크롬으로 게임을 처음부터 엔딩까지 여러 갈래로 조작하고, 확인 항목마다 통과/실패를 찍는다.
// 시간은 __13.tick 으로만 흐르게 하고 Math.random 은 씨앗을 고정해서, 돌릴 때마다 같은 결과가 나온다.
// --shots 를 주면 test-shots/ 에 화면을 저장한다. 실패가 하나라도 있으면 종료 코드 1.
// 갈래(JOBS)끼리는 저장도 화면도 나누지 않으므로 브라우저 다섯 개에 나눠 한꺼번에 돌리고 결과만 모은다. --serial 은 한 브라우저로 차례대로 돌린다.
import { fork } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { open, sleep } from './cdp.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'test-shots');
const WANT_SHOTS = process.argv.includes('--shots');

/* ---------- 지도는 게임 파일에서 읽는다 ---------- */
const src = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const MAPS = {};
for (const m of src.matchAll(/(\w+):\{name:'[^']*'[^\n]*?rows:(\[[^\]]*\])/g)) MAPS[m[1]] = JSON.parse(m[2].replaceAll("'", '"'));

// --part=<자리>:<갈래 번호들> 은 나눠 도는 자식에게만 붙는다. 부모는 브라우저를 열지 않는다.
const PART = process.argv.find((a) => a.startsWith('--part='))?.slice(7).split(':');
const LEAD = !PART && !process.argv.includes('--serial');
const C = LEAD ? null : await open(ROOT, PART ? { port: 5642 + +PART[0], dbg: 9379 + +PART[0] } : {});
const PRE = 'const B=window.__bot,G=window.__13,$=id=>document.getElementById(id);';
const ev = (code) => C.ev(PRE + code);

const BOT = `
const M=${JSON.stringify(MAPS)};
const DK={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'},DV={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
const kd=c=>window.dispatchEvent(new KeyboardEvent('keydown',{code:c})),ku=c=>window.dispatchEvent(new KeyboardEvent('keyup',{code:c}));
const B={log:[],over:[],faces:[],names:[],asked:[],ticks:0,minD:1e9,lines:0,want:{}};window.__bot=B;
B.tk=n=>{G.tick(n);B.ticks+=n};
B.tap=c=>{kd(c);ku(c);B.tk(1)};
B.kd=kd;B.ku=ku;
B.pos=()=>{const S=G.S;return [S.x>>4,(S.y-4)>>4]};
B.ed=()=>{const S=G.S,e=S.en;return e.on&&e.m===S.m&&!e.follow?Math.hypot(e.x-S.x,e.y-S.y):999};
// 대사 상자 안에 글과 선택지가 다 들어가는지 잰다
B.fit=t=>{const m=$('msg'),r=m.getBoundingClientRect(),st=$('stage').getBoundingClientRect();let bad=m.scrollHeight>m.clientHeight+1||r.bottom>st.bottom+1||r.top<st.top-1;
 for(const el of [$('msgT'),...$('choices').children]){const q=el.getBoundingClientRect();if(q.bottom>r.bottom+1||q.right>r.right+1)bad=true}
 if(bad)B.over.push(t.slice(0,40))};
B.face1=()=>{const e=document.querySelector('#vn .who.on');return $('vn').hidden||!e?'':e.dataset.f};
// 선택지는 B.want(질문에 들어 있는 말 → 고를 답)을 따른다. 없으면 첫째. 복도에서 부르는 목소리에는 입을 다문다.
B.pick=(t,opts)=>{for(const k in B.want)if(t.includes(k)){const i=opts.indexOf(B.want[k]);if(i>=0)return i}const s=opts.indexOf('입을 다문다');return s>=0&&t.includes('목소리가 대답을')?s:0};
// 선택지는 뜬 뒤 0.35초 동안 고를 수 없다. 기다렸다가 지금 커서 자리(없으면 -1)에서 i 까지 옮겨 고른다.
B.sel=()=>[...$('choices').children].findIndex(b=>b.classList.contains('sel'));
B.choose=i=>{B.tk(24);let g=0;while(B.sel()!==i&&g++<12)B.tap('ArrowRight');B.tap('KeyZ')};
// 장 표시(chap)와 엔딩 앞 장면(outro)은 시간을 흘려 지나간다. 지나가며 장 표시마다 글과 시계, 빨간 13, 머문 틱을 B.chaps 에,
// 장면이 60% 쯤 지났을 때의 화면(밝은 점 수, 빨간 점 수, 카드가 떴는지, 넘기기 안내)을 B.om 에 적는다.
B.chaps=[];B.om=null;B.omn=-1;
B.lit=a=>{let n=0;for(let i=0;i<a.length;i+=4)if(a[i]+a[i+1]+a[i+2]>90)n++;return n};
B.warm=a=>{let n=0;for(let i=0;i<a.length;i+=4)if(a[i]>24&&a[i]>a[i+1]*1.6&&a[i]>a[i+2]*1.6)n++;return n};
B.pass=()=>{const m=G.mode;
 if(m==='chap'){const L=G.chlog.length,c=B.chaps[B.chaps.length-1];if(!c||c.n!==L){const el=$('chapC');B.chaps.push({n:L,label:$('chapT').textContent,clock:G.chlog[L-1],red:el.querySelectorAll('g.r').length,redc:el.querySelector('g.r')?getComputedStyle(el.querySelector('g.r')).fill:'',shown:!$('chap').hidden,ticks:0})}B.chaps[B.chaps.length-1].ticks++}
 else if(m==='outro'){const o=G.outro;if(o&&o.t>=o.dur*.6&&B.omn!==G.outlog.length){B.omn=G.outlog.length;const a=B.grab(0,0,320,240);B.om={k:o.k,lit:B.lit(a),red:B.warm(a),end:!$('end').hidden,skip:$('skip').classList.contains('on'),cine:$('stage').classList.contains('cine')}}}
 B.tk(1)};
B.outro=()=>{let n=0;while(G.mode==='outro'&&n++<60*8)B.pass();return G.mode};
// 대사를 넘긴다. stop 을 주면 그 말이 다 찍힌 줄에서 멈춘다(화면을 찍을 때 쓴다). stop 이 '@chap' 이면 장 표시가 뜬 때 멈춘다.
B.settle=stop=>{let g=0;while(g++<8000){const m=G.mode;if(m==='chap'&&stop==='@chap')return true;if(m==='chap'||m==='outro'){B.pass();continue}if(m==='fade'){if(stop)return false;B.tk(1);continue}
 if(m==='msg'){const typing=$('more').hidden&&!$('choices').children.length;if(typing){B.tap('KeyZ');continue}
  const t=$('msgT').textContent,w=$('msg').dataset.who,f=B.face1(),nm=$('msg').dataset.name;
  if(stop&&t.includes(stop))return true;
  B.lines++;B.fit(t);if(f&&!B.faces.includes(f))B.faces.push(f);if(nm&&!B.names.includes(nm))B.names.push(nm);
  if($('choices').children.length){const opts=[...$('choices').children].map(b=>b.textContent);const i=B.pick(t,opts);B.asked.push(t);B.log.push('? '+t+' ['+opts.join('/')+'] -> '+opts[i]);B.choose(i)}
  else{B.log.push((w?'['+w+(f?'|'+f:'')+'] ':'')+t);B.tap('KeyZ')}
  continue}
 break}return stop?false:G.mode};
// 한 칸씩 다시 길을 찾아 걷는다. 손님이 같은 방에 있으면 둘레를 피해서 가고, 서 있는 사람은 돌아간다.
B.run=(gx,gy)=>{let guard=0;while(guard++<600){const S=G.S,mk=S.m,e=S.en;const [sx,sy]=B.pos();if(sx===gx&&sy===gy)return 'ok';
 const rows=M[mk],W=rows[0].length,H=rows.length,near=e.on&&e.m===mk&&!e.follow,ex=near?e.x/16:-99,ey=near?(e.y-4)/16:-99;
 const blk=new Set(G.npcs().map(n=>n.x+','+n.y));
 const plan=R=>{const prev={},q=[[sx,sy]];prev[sx+','+sy]=null;
  while(q.length){const [x,y]=q.shift();if(x===gx&&y===gy)break;
   for(const d in DV){const nx=x+DV[d][0],ny=y+DV[d][1],k=nx+','+ny;
    if(nx<0||ny<0||nx>=W||ny>=H||!'.,'.includes(rows[ny][nx])||blk.has(k)||(k in prev))continue;
    if(R&&Math.hypot(nx+.5-ex,ny+.5-ey)<R)continue;
    prev[k]=[x,y,d];q.push([nx,ny])}}
  if(!((gx+','+gy) in prev))return null;let c=[gx,gy],first=null;
  while(prev[c[0]+','+c[1]]){const pr=prev[c[0]+','+c[1]];first=[pr[2],c[0],c[1]];c=[pr[0],pr[1]]}return first};
 const st=plan(3.2)||plan(2.2)||plan(1.4)||plan(0);if(!st)return 'nopath';
 const [d,tx,ty]=st,cx=tx*16+8,cy=ty*16+12;kd(DK[d]);let n=0;
 while(n++<40&&G.mode==='play'){const S2=G.S;if(S2.m!==mk)break;if((d==='right'&&S2.x>=cx)||(d==='left'&&S2.x<=cx)||(d==='down'&&S2.y>=cy)||(d==='up'&&S2.y<=cy))break;B.tk(1);B.minD=Math.min(B.minD,B.ed())}
 ku(DK[d]);if(G.mode!=='play'){B.settle();if(G.mode!=='play')return 'stopped:'+G.mode}}
 return 'guard'};
B.door=(d,stop)=>{const mk=G.S.m;kd(DK[d]);let n=0;while(n++<90&&G.mode==='play'&&G.S.m===mk)B.tk(1);ku(DK[d]);if(stop)while(G.mode==='fade'&&n++<300)B.tk(1);const r=B.settle(stop);return stop?r:G.S.m};
B.face=d=>{kd(DK[d]);B.tk(1);ku(DK[d])};
B.flush=()=>{const l=B.log;B.log=[];return l};
// 걸어가서 조사하고, 그동안 나온 글을 돌려준다
B.use=(x,y,d)=>{const w=B.run(x,y);B.face(d);if(G.mode!=='play')B.settle();B.tap('KeyZ');B.settle();return (w==='ok'?[]:['!'+w]).concat(B.flush())};
B.wait=s=>{let n=Math.round(s*60);while(n-->0){if(G.mode!=='play'){B.settle();if(G.mode!=='play')break}B.tk(1)}};
B.pad=code=>{if(G.mode!=='pad')return 'nopad:'+G.mode;[...code].forEach((c,i)=>{for(let k=0;k<+c;k++)B.tap('ArrowUp');if(i<3)B.tap('ArrowRight')});const shown=[...$('digs').querySelectorAll('output')].map(x=>x.textContent).join('');B.tap('KeyZ');B.settle();return shown};
// 복도 쪽 문 앞 자리, 방에서 나가는 자리, 방마다 숨는 자리
const HD={r11:[2,2,'up'],r12:[7,2,'up'],r13:[12,2,'up'],r14:[17,2,'up'],bath:[7,4,'down'],lobby:[21,3,'right']};
const EX={r12:[4,6,'down'],r11:[2,6,'down'],r13:[4,6,'down'],r14:[7,6,'down'],bath:[3,1,'up'],lobby:[2,2,'up']};
const HIDE={r12:[8,3,'up'],r11:[1,3,'up'],r14:[8,3,'up'],lobby:[14,3,'up'],bath:[5,2,'right'],r13:[8,3,'up']};
B.exit=stop=>{const [x,y,d]=EX[G.S.m];const w=B.run(x,y);if(w!=='ok')return w;return B.door(d,stop)};
B.enter=to=>{const [x,y,d]=HD[to];const w=B.run(x,y);if(w!=='ok')return w;B.door(d);return G.S.m};
// 복도에서 to 로 들어가면 시계가 얼마나 가나(게임의 judge 와 같은 셈). -1 은 위반(손님), -2 는 셋째 밤 시계를 두고 되돌아감.
// 기준은 나온 방(a.from)으로 되돌아가는지. 되돌아가면 0, 규칙대로 앞으로 가면 +1.
// 새 종류: stepsby(함정)는 빈 복도와 같고, bell3 은 열세 단처럼 1층이 위반, ajar 는 13호실이 위반, clash 는 나온 방(발자국이 끊긴 방)이 위반이고 나머지는 +1,
// shadow 는 둘째 그림자가 떨어지기 전에 앞으로 가면 위반.
B.score=to=>{const S=G.S,a=S.an;if(!a)return 0;const back=to===a.from;
 if(a.t==='none'||a.t==='plant'||a.t==='door13'||a.t==='stepsby')return back?0:1;
 if(a.t==='twin'||a.t==='steps')return to===a.to?-1:back?0:1;
 if(a.t==='stairs13'||a.t==='bell3')return to==='lobby'?-1:back?0:1;
 if(a.t==='ajar')return to==='r13'?-1:back?0:1;
 if(a.t==='clash')return to===a.to?-1:1;
 if(a.t==='shadow')return back?0:a.done?1:-1;
 if(a.t==='clock')return S.night<3?(back?1:-1):(back?-2:2);return 0};
B.open=to=>{const S=G.S;if(S.day)return ['r12','bath','lobby'].includes(to);if(to==='r11')return S.inv.includes('11호 열쇠');if(to==='r14')return S.night!==1;if(to==='r13')return !!S.P.key13;return true};
// 걸리지 않고(시계를 잃지 않고) 들어갈 수 있나
B.safe=to=>B.score(to)>=0;
// 가장 이득인 방. 같으면 12호, 화장실, 11호, 14호, 1층, 13호 차례(1층은 들어서면 일이 생기므로 뒤, 13호는 거기서 나왔을 때 가는 시계를 보고 되돌아갈 자리).
B.alt=()=>{const c=['r12','bath','r11','r14','lobby','r13'].filter(B.open);c.sort((a,b)=>B.score(b)-B.score(a));return c[0]};
// 그림자 둘이 붙은 복도에서는 먼저 가만히 서서 떨어져 나가게 둔다(코하쿠의 말대로)
B.still=()=>{const a=G.S.an;if(G.S.m==='hall'&&a&&a.t==='shadow'&&!a.done)B.wait(5.8)};
B.go=to=>{let g=0;while(G.S.m!==to&&g++<20){
  if(G.mode!=='play')return 'mode:'+G.mode;
  if(G.S.m!=='hall'){B.exit();if(G.S.m!=='hall')return 'exitfail:'+G.S.m;continue}
  if(G.S.en.on)return 'guest';
  B.still();B.enter(B.safe(to)?to:B.alt())}
 return G.S.m===to?'ok':'loop:'+G.S.m};
// 규칙대로 대응하면서 복도를 드나들어 시계를 민다
B.push=target=>{let g=0;const seen=[];while(G.S.clock<target&&g++<40&&G.mode==='play'&&!G.S.en.on){
  if(G.S.m!=='hall'){B.exit();const a=G.S.an;seen.push(a?a.t:'-');continue}
  B.still();B.enter(B.alt())}
 return {clock:G.S.clock,seen}};
B.hide=()=>{const h=HIDE[G.S.m];const w=B.run(h[0],h[1]);if(w!=='ok')return w;B.face(h[2]);B.tap('KeyZ');B.settle();return G.S.hidden?'ok':'nothidden:'+G.mode};
// 숨어서 센다. 손님이 옷장 바로 앞에 서 있는 동안(…문 바로 앞에 서 있다)은 수가 늘면 안 된다. B.hold 에 그 시간과 어긋남을 적는다.
B.count=()=>{let n=0;const seen=[];B.hold={ticks:0,grew:false};while(n++<60*60&&G.mode==='play'&&G.S.en.on){const h0=G.S.hc;B.tk(1);const t=$('hidebar').textContent;if(t.includes('문 바로 앞')){B.hold.ticks++;if(G.S.hc>h0)B.hold.grew=true}if(seen[seen.length-1]!==t)seen.push(t)}return seen};
B.evade=()=>{if(G.S.m==='hall')B.enter('r12');const h=B.hide();if(h!=='ok')return {h,mode:G.mode};const seen=B.count();const gone=!G.S.en.on,bar=$('hidebar').textContent;B.tap('KeyZ');return {h,gone,counted:seen.filter(t=>/하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열/.test(t)).length,bar,out:!G.S.hidden,minD:Math.round(B.minD),hold:B.hold.ticks,holdGrew:B.hold.grew}};
// 셋째 밤 5시 10분 뒤의 마지막 추격. 아직 안 나왔으면(방 안에서 5시 10분) 복도로 나가서 부르고, 숨어서 열셋을 센다.
B.finale=()=>{const v0=G.seen;let trig='none';if(G.S.en.on)trig=G.S.m;else if(G.S.m!=='hall'&&G.S.m!=='lobby'){B.exit();if(G.S.en.on)trig='hall'}
 const a=B.flush(),s=B.st(),last=G.S.F.last;const e=s.en?B.evade():null;return {trig,a,s,e,last,seen:+(G.seen-v0).toFixed(2),vlog:G.vlog.slice(-8)}};
// 효과음 하나를 엿듣는다. 부를 때마다 인자를 적고, off() 로 되돌린다.
B.spy=n=>{const f=G.sfx[n],calls=[];G.sfx[n]=(...a)=>{calls.push(a);return f(...a)};calls.off=()=>{G.sfx[n]=f};return calls};
// 화면(320×240)의 한 구역에서 손님 얼굴 색(#cdd1cb)에 가까운 점의 수와 가장 밝은 점
B.px=(x,y,w,h)=>{const d=$('cv').getContext('2d').getImageData(x,y,w,h).data;let face=0,max=0;for(let i=0;i<d.length;i+=4){if(Math.abs(d[i]-205)<14&&Math.abs(d[i+1]-209)<14&&Math.abs(d[i+2]-203)<14)face++;max=Math.max(max,(d[i]+d[i+1]+d[i+2])/3)}return {face,max:Math.round(max)}};
B.bed=()=>{B.run(2,4);B.face('left');B.tap('KeyZ');B.settle();return B.flush()};
// 방향키를 n 틱 동안 누르고 있는다
B.keep=(d,n)=>{kd(DK[d]);B.tk(n);ku(DK[d])};
// 화면 한 구역의 점들. 손전등 떨림이 섞이지 않게 그리는 동안만 Math.random 을 고정한다(씨앗 순서는 그대로 남는다).
B.grab=(x,y,w,h)=>{const R=Math.random;Math.random=()=>.5;G.tick(0);Math.random=R;return [...$('cv').getContext('2d').getImageData(x,y,w,h).data]};
B.cmp=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>24)n++;return n};
B.red=a=>{let n=0;for(let i=0;i<a.length;i+=4)if(a[i]>70&&a[i]>a[i+1]*1.8&&a[i]>a[i+2]*1.8)n++;return n};
B.blue=a=>{let n=0;for(let i=0;i<a.length;i+=4)if(a[i+2]>a[i]+12&&a[i+2]>28)n++;return n};
B.bright=a=>{let m=0;for(let i=0;i<a.length;i+=4)m=Math.max(m,(a[i]+a[i+1]+a[i+2])/3);return Math.round(m)};
// 무대 위 한 요소를 탭(끌기 dx)한다
B.touch=(el,dx=0,type='touch')=>{const q=el.getBoundingClientRect(),x=q.left+q.width/2,y=q.top+Math.min(q.height/2,20);const pe=(t,x)=>el.dispatchEvent(new PointerEvent(t,{bubbles:true,clientX:x,clientY:y,pointerType:type}));pe('pointerdown',x);pe('pointerup',x+dx);B.tk(1)};
B.st=()=>{const S=G.S,e=S.en;return {mode:G.mode,m:S.m,tile:B.pos(),night:S.night,day:S.day,clock:S.clock,deck:S.deck,inv:S.inv,F:S.F,P:S.P,an:S.an,tw:S.tw,hidden:!!S.hidden,en:e.on?{m:e.m,mode:e.mode,follow:!!e.follow,d:Math.round(B.ed())}:null,npcs:G.npcs().map(n=>n.id),goal:G.goal(),deaths:G.deaths}};
B.until=sub=>B.settle(sub);
B.end=()=>({hidden:$('end').hidden,k:G.S&&G.S.end,h:$('endH').textContent,p:[...$('endP').children].map(x=>x.textContent),tag:$('endTag').textContent,retry:!$('retry').hidden,rt:$('retry').textContent,ch2:!$('ch2').hidden,rec:$('endRec').textContent,on:[...$('endRec').querySelectorAll('span.on')].map(x=>x.textContent),hint:$('endHint').hidden?'':$('endHint').textContent});
// 저장된 판(새로고침 뒤 이어서 할 판)
B.saved=()=>{try{const v=JSON.parse(localStorage.getItem('r13:save'));return v?{deaths:v.deaths,s:JSON.parse(v.cp)}:null}catch(e){return null}};
// 조사 키(또는 터치 A)를 누른 채 있는 동안 대사가 몇 줄 넘어가는지. 선택지가 뜨면 멈추는지도 본다.
B.holdA=(touch,max=240)=>{const a=document.querySelector('[data-k="a"]');const down=()=>touch?a.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})):kd('KeyZ'),up=()=>touch?a.dispatchEvent(new PointerEvent('pointerup',{bubbles:true})):ku('KeyZ');
 const texts=[G.line.text];down();let n=0;while(n++<max&&!(G.line.opts&&!G.line.typing)&&G.mode==='msg'){B.tk(1);if(texts[texts.length-1]!==G.line.text)texts.push(G.line.text)}
 const atChoice=!!G.line.opts;B.tk(60);const still=G.mode==='msg'&&!!G.line.opts;up();B.tk(1);return {texts,atChoice,still,q:G.line.text,ticks:n}};
// 겹쳐 뜨는 화면의 내용이 무대 밖으로 나가지 않는지 잰다
B.inside=id=>{const st=$('stage').getBoundingClientRect(),el=$(id);if(el.scrollHeight>el.clientHeight+1)return false;return [...el.querySelectorAll('*')].every(c=>{if(!c.offsetParent)return true;const q=c.getBoundingClientRect();return q.top>=st.top-1&&q.bottom<=st.bottom+1&&q.left>=st.left-1&&q.right<=st.right+1})};
return 1;`;

/* ---------- 확인 항목 ---------- */
const results = [];
const DECKS = [];
const SEQ1 = JSON.parse(src.match(/const SEQ=\{1:(\[[^\]]*\])/)[1].replaceAll("'", '"'));
let view = '';
const check = (name, ok, detail = '') => { results.push({ view, name, ok: !!ok, detail }); if (!ok) console.log(`  실패 [${view}] ${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };
const has = (lines, text) => lines.some((l) => l.includes(text));
// 엔딩 앞 도트 장면. 엔딩마다 꼭 지나야 하는 박자(소리와 움직임이 바뀌는 때)와, 장면 가운데 화면이 검지 않은지(밝은 점 수)를 본다.
const ENAME = { bad: '체크아웃', regular: '단골', bus: '아침 버스', umbrella: '우산', rain: '비 그침' };
const OBEAT = { rain: ['door', 'rainstop', 'bell1', 'bell2', 'bell3', 'kumb'], umbrella: ['door', 'umb', 'bus'], bus: ['door', 'bus', 'depart'], regular: ['door', 'guest', 'look'], bad: ['date', 's1', 's4', 'drip'] };
const outroCheck = async (k, why) => {
  const r = await ev(`return {o:G.outlog.slice(-1)[0]||null,om:B.om,mode:G.mode,cine:$('stage').classList.contains('cine'),skip:$('skip').classList.contains('on')}`);
  const o = r.o || {};
  check(`${why}: ${ENAME[k]} 카드 전에 그 엔딩만의 도트 장면(3~6초)을 끝까지 지남`, o.k === k && o.skip === false && o.t >= 3 && o.t <= 6.2 && OBEAT[k].every((b) => o.beats.includes(b)), JSON.stringify(o));
  check(`${why}: ${ENAME[k]} 장면 가운데 화면이 그려져 있고 넘기기 안내가 보임(카드는 아직)`, r.om && r.om.k === k && r.om.lit > 4000 && !r.om.end && r.om.skip && r.om.cine && (k !== 'bad' || r.om.red > 4000), JSON.stringify(r.om));
  check(`${why}: 장면 뒤 ${ENAME[k]} 카드에 닿고 장면 표시(검은 띠, 안내)는 걷힘`, r.mode === 'end' && !r.cine && !r.skip, JSON.stringify(r));
};
// 밤과 낮이 바뀔 때마다 장 표시가 한 번씩, 차례대로. 시계의 13만 빨강.
const chapCheck = async (want) => {
  const r = await ev(`return {log:G.chlog.slice(),chaps:B.chaps.map(c=>({l:c.label,c:c.clock,red:c.red,t:c.ticks}))}`);
  check(`밤과 낮이 바뀔 때마다 장 표시가 차례대로 뜸(${want.join(', ')})`, r.log.map((x) => x.split(' ').slice(0, 2).join(' ')).join() === want.join() && r.chaps.length === want.length && r.chaps.every((c) => c.t >= 100 && c.t <= 125), JSON.stringify(r));
  check('장 표시의 점 글자 시계에서 13만 빨강', r.chaps.every((c) => c.red === (/:13$/.test(c.c) ? 2 : 0)), JSON.stringify(r.chaps));
};
let shooting = false;
let retryNote = '';
let gap = null;
// 화면을 찍기 전에 한 번 그릴 때 Math.random 을 쓰지 않는다(손전등 떨림만 고정). 씨앗 순서가 그대로라
// --shots 를 주든 안 주든 갈래마다 같은 판이 되고, 확인 항목과 숫자(대사 줄 수, 게임 내 시간)도 같다.
const shot = async (name, sel = '#stage') => {
  if (!WANT_SHOTS || !shooting) return;
  mkdirSync(SHOTS, { recursive: true });
  await ev('const R=Math.random;Math.random=()=>.5;G.tick(0);Math.random=R;return 1');
  await sleep(350);
  const box = sel ? await ev(`const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x,y:r.y+scrollY,width:r.width,height:r.height}`) : null;
  await C.shot(path.join(SHOTS, `${name}.png`), box ? { clip: { ...box, scale: 1 } } : {});
};

if (C) await C.send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{let a=13>>>0;Math.random=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};window.requestAnimationFrame=()=>0})()` });

// 제목 화면에서 체크인(프롤로그)을 지나 첫째 밤 12호실에 설 때까지
async function begin(label, metrics, P = '', hold = '', bo = {}) {
  view = label;
  // 갈래마다 새 프로필처럼: 앞 갈래가 남긴 저장, 본 엔딩, 읽은 대사를 지우고 연다(같은 크롬, 같은 주소라 그대로면 이어짐).
  // 게임 페이지는 떠날 때(pagehide) 읽은 대사를 남기므로, 빈 페이지로 먼저 떠난 뒤에 이 주소의 저장소를 지운다.
  await C.send('Page.navigate', { url: 'about:blank' });
  await sleep(400);
  await C.send('Storage.clearDataForOrigin', { origin: C.base.replace(/\/$/, ''), storageTypes: 'local_storage' });
  await C.go('index.html', metrics);
  await C.ev('const G=window.__13,$=id=>document.getElementById(id);' + BOT);
  const mob = !!metrics.mobile;
  const lay = await ev(`const st=$('stage').getBoundingClientRect(),c=document.querySelector('.ctl'),cs=getComputedStyle(c),cr=c.getBoundingClientRect();
    const small=[...document.querySelectorAll('button,input')].filter(b=>b.offsetParent&&(b.getBoundingClientRect().height<40)).map(b=>b.textContent.trim()||b.id);
    return {sw:document.documentElement.scrollWidth,iw:innerWidth,ih:innerHeight,ctl:cs.display,ctlBottom:Math.round(cr.bottom),small,title:!$('title').hidden,fit:B.inside('title'),clock:!!document.querySelector('#clock svg'),mark:!!document.querySelector('#title h2 svg'),imgs:[...document.querySelectorAll('#vn img')].map(i=>i.naturalWidth),ch:$('clock').getBoundingClientRect().height,co:getComputedStyle($('clock')).opacity,silent:getComputedStyle(document.querySelector('#title .touch')).display,keys:parseFloat(getComputedStyle(document.querySelector('#title .keys')).fontSize),lab:parseFloat(getComputedStyle(document.querySelector('#title label')).fontSize),coarse:matchMedia('(pointer:coarse)').matches,cont:!$('contRow').hidden,rec:!$('titleRec').hidden,sk:Object.keys(localStorage).filter(k=>k.startsWith('r13:')&&k!=='r13:opt')}`);
  check('가로로 넘치지 않음', lay.sw <= lay.iw, `${lay.sw}/${lay.iw}`);
  check('제목 화면이 뜨고 무대 안에 다 들어감', lay.title && lay.fit);
  check('점 글자 표식이 그려짐', lay.clock && lay.mark);
  check('누르는 곳 높이 40px 이상', lay.small.length === 0, lay.small.join(','));
  check('대화 그림 열한 장(코하쿠 다섯, 마을 사람 여섯)을 불러옴', lay.imgs.length === 11 && lay.imgs.every((w) => w > 0), lay.imgs.join(','));
  check('복도 시계 표시가 12px 이상이고 불투명도 .85', lay.ch >= 11.9 && lay.co === '0.85', `${lay.ch} ${lay.co}`);
  // 앞 갈래의 폰 흉내(pointer:coarse)가 같은 크롬에 남을 수 있어서, 기대값은 페이지가 보는 포인터로 정한다.
  if (mob) check('폰에서는 터치 포인터로 잡힘', lay.coarse);
  check(lay.coarse ? '터치 기기 제목 화면에 무음 모드 안내가 보임' : '데스크톱 제목 화면에는 무음 모드 안내가 없음', lay.coarse ? lay.silent === 'block' : lay.silent === 'none', lay.silent);
  check('제목 화면 작은 글이 12px 이상', lay.keys >= 12 && lay.lab >= 12, `${lay.keys} ${lay.lab}`);
  check('저장이 없으면 제목 화면에 이어서 단추와 본 엔딩 기록이 없음', !lay.cont && !lay.rec && lay.sk.length === 0, JSON.stringify(lay.sk));
  // 음성 수는 게임에서 읽는다(음성 줄이 늘면 같이 는다)
  const VN = await ev('return G.vox.length');
  { let pre = 0; for (let i = 0; i < 24 && pre < VN; i += 1) { pre = await ev('return G.pre'); if (pre < VN) await sleep(250); }
    const st = await ev('return {ac:typeof AudioContext,loaded:G.loaded}');
    check('음성과 효과음 mp3 를 첫 탭 전에(페이지를 열 때) 미리 받음', pre >= VN && st.loaded === 0, `${pre} loaded=${st.loaded}`); }
  if (mob) {
    check('터치 조작판이 보임', lay.ctl === 'flex');
    check('조작판이 한 화면 안에 들어옴', lay.ctlBottom <= lay.ih, `${lay.ctlBottom}/${lay.ih}`);
  }
  await shot(`${P}01-title`, mob ? null : '#stage');

  await ev(`$('nm').value='서리';$('nk').value='리야';$('goFull').click();return 1`);
  let n = 0;
  for (let i = 0; i < 40 && n < VN; i += 1) { await sleep(250); n = await ev('return G.loaded'); }
  const vox = await ev('return G.vox.length');
  check('음성 파일을 전부 불러옴', n === vox, `${n}/${vox}`);
  { const sil = await ev('return G.sil');
    check('첫 탭 때 소리 없는 audio(playsinline, loop)를 틀어 무음 스위치를 우회', sil && sil.inline && sil.loop && !sil.paused, JSON.stringify(sil)); }
  let r = await ev(`const ok=B.until('어서 오세요');return {ok,vn:!$('vn').hidden,face:B.face1(),name:$('msg').dataset.name}`);
  check('체크인 장면에 코하쿠가 웃는 얼굴로 나옴', r.ok && r.vn && r.face === 'smile', JSON.stringify(r));
  check('이름을 알기 전에는 야간 직원이라고 뜸', r.name === '야간 직원', r.name);
  r = await ev(`const t0=G.line.text;B.touch($('msgT'),40,'${mob ? 'touch' : 'mouse'}');const drag=G.line.text===t0;B.touch($('msgT'),3,'${mob ? 'touch' : 'mouse'}');return {t0,t1:G.line.text,drag,name:parseFloat(getComputedStyle($('msg'),'::before').fontSize)}`);
  check(mob ? '대사 상자를 탭하면 다음 줄로 넘어가고, 끌면 넘어가지 않음' : '대사 상자를 클릭하면 다음 줄로 넘어가고, 끌면 넘어가지 않음', r.drag && r.t1 !== r.t0 && r.t1.includes('사람을 찾고 있어요'), JSON.stringify(r));
  check('화자 이름표가 12px 이상', r.name >= 12, String(r.name));
  await shot(`${P}02-checkin`, mob ? null : '#stage');
  await ev(`B.until('적었어요');return 1`);
  await shot(`${P}03-checkin-eerie`);
  if (hold) {
    r = await ev(`return B.holdA(${hold === 'touch'})`);
    check(hold === 'touch' ? '터치 조사 단추를 누르고 있으면 대사가 저절로 넘어가고, 선택지에서 멈춤' : '조사 키를 누르고 있으면 대사가 저절로 넘어가고, 선택지에서 멈춤(골라지지 않음)', r.texts.length >= 3 && r.atChoice && r.still && r.q.includes('종을 쳐 볼까'), JSON.stringify(r));
  }
  r = await ev(`B.until('종을 쳐 볼까');B.tk(30);const t0=G.line.text;B.touch($('msgT'));const still=G.mode==='msg'&&!!G.line.opts&&G.line.text===t0;B.touch($('choices'));return {still,still2:G.mode==='msg'&&!!G.line.opts}`);
  check('선택지가 떠 있을 때 대사 상자를 탭해도 골라지지 않음', r.still && r.still2, JSON.stringify(r));
  if (bo.chapSkip) {
    // 장 표시는 처음 0.25초 동안은 키를 눌러도 넘어가지 않고, 그 뒤에 새로 누르면 넘어가 다음 줄을 읽는다
    r = await ev(`const ok=B.settle('@chap');const lab=$('chapT').textContent,red=$('chapC').querySelectorAll('g.r').length;B.tk(6);B.tap('KeyZ');const early=G.mode;B.tk(20);B.tap('KeyZ');return {ok,lab,red,early,after:G.mode,line:G.line.text,hidden:$('chap').hidden,log:G.chlog.slice()}`);
    check('밤이 시작될 때 장 표시(첫째 밤, 점 글자 03:13, 13만 빨강)가 뜸', r.ok && r.lab === '첫째 밤' && r.red === 2 && r.log.join() === '첫째 밤 03:13', JSON.stringify(r));
    check('장 표시는 처음 0.25초 동안은 넘어가지 않고, 그 뒤 조사 키로 넘기면 다음 줄을 읽음', r.early === 'chap' && r.after === 'msg' && r.hidden && r.line.includes('빗소리에 눈을 떴다'), JSON.stringify(r));
  }
  r = await ev(`B.settle();return {log:B.flush(),st:B.st(),faces:B.faces,vlog:G.vlog,vn:!$('vn').hidden,chaps:B.chaps.slice()}`);
  if (!bo.chapSkip) { const c = r.chaps[0] || {};
    check('체크인 뒤 첫째 밤 장 표시를 지남(점 글자 03:13, 13만 빨강, 1.9초쯤 머묾)', r.chaps.length === 1 && c.label === '첫째 밤' && c.clock === '첫째 밤 03:13' && c.red === 2 && c.redc === 'rgb(208, 57, 47)' && c.shown && c.ticks >= 100 && c.ticks <= 125, JSON.stringify(r.chaps)); }
  check('종을 두 번 치고 세 번째는 막힘', has(r.log, '종 위에 손을 얹었다') && r.vlog.includes('bell1') && r.vlog.includes('bell2') && r.vlog.includes('k_p6'));
  check('표정 네 가지가 다 나옴', ['smile', 'smug', 'eerie', 'surprised'].every((f) => r.faces.includes(f)), r.faces.join(','));
  check('대사에 이름이 들어감', has(r.log, '] 서리.'));
  check('첫째 밤 12호실에서 눈을 뜸', r.st.mode === 'play' && r.st.m === 'r12' && r.st.night === 1 && !r.vn && has(r.log, '빗소리에 눈을 떴다'), JSON.stringify([r.st.mode, r.st.m, r.st.night]));
  DECKS.push({ label, deck: r.st.deck });
  // 좁은 무대(폰)에서는 작은 방을 2배로 그리므로, 책상 칸(16,32)이 화면에 찍힌 자리와 크기를 G.zoom 으로 바꿔 잰다
  const f = await ev(`B.tk(2);const [cx,cy]=G.cam(),z=G.zoom,X=16-cx,Y=32-cy;return {on:$('note').classList.contains('on'),notes:G.notes.slice(),desk:B.bright(z?B.grab((X-z[0])*2,(Y-z[1])*2,32,32):B.grab(X,Y,16,16)),heard:G.S.P.heard.slice(),z,sw:$('stage').clientWidth}`);
  check('첫 조작 때는 할 일 알림이 뜨지 않음(책상 이야기는 대사가 이미 함)', !f.on && f.notes.length === 0, JSON.stringify(f.notes));
  check('첫 조작 때 책상 위 물건이 어둠 속에서 반짝임', f.desk >= 80, String(f.desk));
  check('코하쿠가 한 말: 체크인 때 들은 말이 적혀 있음', f.heard.includes('k_p7') && f.heard.includes('k_p6'), f.heard.join());
  check(f.sw < 480 ? '좁은 무대(폰)에서는 작은 방(12호실)을 정수 2배로 크게 그림' : '넓은 무대에서는 방을 원래 크기로 그림', f.sw < 480 ? !!f.z && f.z.length === 2 : f.z === null, JSON.stringify([f.sw, f.z]));
  return mob;
}

// 한 갈래를 끝까지 간다. o: eat[2], sign, answer, tear, give, expect, shots, wrong(일부러 틀리기), die(잡혔다가 다시 하기), tw2(둘째 밤 프런트 둘)
async function route(label, metrics, o) {
  const P = metrics.mobile ? 'm-' : '';
  shooting = !!o.shots;
  gap = null;
  const mob = await begin(label, metrics, P, o.hold);
  let r;

  /* ----- 첫째 밤 ----- */
  r = await ev(`return {bed:B.bed(),desk:B.use(1,3,'up'),mode:G.mode,rules:!$('rules').hidden,n:$('rules').querySelectorAll('li').length,goal:$('goal').textContent,st:B.st()}`);
  check('규칙을 지키기 전에는 잘 수 없음', has(r.bed, '아직 잠들 수 없다'));
  check('손전등과 규칙표를 얻음', r.st.inv.includes('손전등') && r.st.inv.includes('심야 숙박 안내'));
  check('규칙표 일곱 줄과 할 일이 소지품 창에 뜸', r.mode === 'inv' && r.rules && r.n === 7 && r.goal.includes('프런트'), `${r.mode} ${r.n} ${r.goal}`);
  await shot(`${P}04-rules`, mob ? null : '#stage');
  r = await ev(`const after=(a,b)=>!!($(a).compareDocumentPosition($(b))&4);const s=$('invS'),sr=s.getBoundingClientRect(),li=$('rules').querySelector('li').getBoundingClientRect();
    const fs=sel=>[...document.querySelectorAll(sel)].map(e=>parseFloat(getComputedStyle(e).fontSize));const small=['#inv h3','#rules li','#rules .sub','#invL span','#invHelp'].flatMap(fs).filter(v=>v<12);
    B.touch(s);const still=G.mode==='inv';
    return {rlast:$('rlast').textContent,coarse:matchMedia('(pointer:coarse)').matches,order:after('goal','rules')&&after('rules','heard')&&after('heard','invL'),first:li.bottom<=sr.bottom+1,hint:$('invHint').textContent,more:!$('invMore').hidden,over:s.scrollHeight>s.clientHeight,small,still}`);
  check('소지품 창 차례가 지금 할 일 → 심야 숙박 안내 → 코하쿠가 한 말 → 소지품이고, 규칙 1이 첫 화면에 보임', r.order && r.first, JSON.stringify(r));
  check(r.coarse ? '소지품 창 닫기 안내가 터치 조작(조사나 소지품, 쓸어 넘기기)을 말함' : '소지품 창 닫기 안내가 키(조사 키나 X)를 말함', r.coarse ? r.hint.includes('조사나 소지품') && r.hint.includes('쓸어') && !r.hint.includes('X') : r.hint.includes('X'), r.hint);
  check('아래에 더 있을 때만 ▼ 가 보임', r.more === r.over, JSON.stringify([r.more, r.over]));
  check('소지품 창 글자가 모두 12px 이상', r.small.length === 0, r.small.join(','));
  check('소지품 창에서는 탭해도 닫히지 않음', r.still);
  check('규칙표 맨 아래 줄은 처음에는 번져서 뒷말이 안 보임', r.rlast.includes('번져 있다') && !r.rlast.includes('돌려주세요'), r.rlast);
  if (mob) {
    r = await ev(`B.tap('KeyX');const b=document.querySelector('[data-k="right"]'),x0=G.S.x;b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));B.tk(20);b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));return {dx:Math.round(G.S.x-x0)}`);
    check('터치 십자키로 움직임', r.dx > 10, `dx=${r.dx}`);
    // 진짜 터치(CDP)로 ▶ 를 누른 채 손가락을 떼지 않고 ▼ 로 밀면 방향이 아래로 바뀌고, 떼면 멈춘다
    const pt = await ev(`const g=k=>{const q=document.querySelector('[data-k="'+k+'"]').getBoundingClientRect();return [q.left+q.width/2,q.top+q.height/2]};return {r:g('right'),d:g('down')}`);
    const touch = (type, p) => C.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [] });
    await touch('touchStart', pt.r);
    const s1 = await ev(`B.tk(8);return {dir:G.S.dir,x:G.S.x,y:G.S.y}`);
    for (let i = 1; i <= 4; i += 1) await touch('touchMove', [pt.r[0] + (pt.d[0] - pt.r[0]) * i / 4, pt.r[1] + (pt.d[1] - pt.r[1]) * i / 4]);
    const s2 = await ev(`B.tk(8);return {dir:G.S.dir,x:G.S.x,y:G.S.y}`);
    await touch('touchEnd');
    const s3 = await ev(`const x=G.S.x,y=G.S.y;B.tk(8);return {moved:G.S.x!==x||G.S.y!==y,held:G.S.moving}`);
    check('터치 십자키를 ▶ 에서 ▼ 로 손가락을 떼지 않고 밀면 아래로 방향이 바뀌고, 떼면 멈춤', s1.dir === 2 && s2.dir === 0 && !s3.moved, JSON.stringify([s1, s2, s3]));
  } else await ev(`B.tap('KeyX');return 1`);

  r = await ev(`const w=B.go('lobby');const a=B.flush();return {w,a,st:B.st()}`);
  check('복도를 지나 프런트로 내려감', r.w === 'ok' && has(r.a, '13은 없네') && has(r.a, '코하쿠가 서 있다'), r.w);
  check('밤의 프런트에 코하쿠가 서 있음', r.st.npcs.join() === 'kohaku');
  await shot(`${P}05-desk`);
  r = await ev(`const a=B.use(4,4,'up');return {a,st:B.st(),vlog:G.vlog}`);
  check('코하쿠에게 11호 열쇠를 받음', r.st.inv.includes('11호 열쇠') && r.vlog.includes('k_n1b'));
  check('계단 이야기는 웃지 않는 얼굴로 함', has(r.a, '[kohaku|eerie] …계단이 열세 단이면'));
  { const q = await ev(`const n=$('note'),q=n.getBoundingClientRect(),st=$('stage').getBoundingClientRect(),c=$('clock').getBoundingClientRect(),l=$('loc').getBoundingClientRect();return {on:n.classList.contains('on'),t:n.textContent,inside:q.left>=st.left&&q.right<=st.right&&q.bottom<=st.bottom,clear:q.top>c.bottom&&q.top>l.bottom,heard:G.S.P.heard.slice()}`);
    check('할 일이 바뀌면 방 이름과 따로 짧은 줄로 알림', q.on && q.t.startsWith('할 일') && q.t.includes('11호실 서랍에서 퓨즈를 찾는다') && q.inside && q.clear, JSON.stringify(q));
    check('코하쿠가 한 말: 계단 이야기가 적힘', ['k_n1c', 'k_n1d', 'k_n1e'].every((k) => q.heard.includes(k)), q.heard.join()); }

  r = await ev(`B.exit();G.tick(0);return {st:B.st(),p11:G.plate(2),p12:G.plate(7),p13:G.plate(12),p14:G.plate(17),zh:G.zoom}`);
  check('첫 이상 현상: 11호 문패가 13으로 바뀜', r.st.an && r.st.an.t === 'twin' && r.p11 === '13' && r.p12 === '12' && r.p13 === '' && r.p14 === '14', JSON.stringify([r.st.an, r.p11, r.p13]));
  if (mob) check('폰에서도 복도는 원래 크기로 그림(이상 현상과 문패를 한눈에)', r.zh === null, JSON.stringify(r.zh));
  await ev(`B.run(4,3);B.face('up');return 1`);
  await shot(`${P}06-twin`);
  if (o.wrong) {
    r = await ev(`B.enter('r11');const a=B.flush(),s1=B.st(),loc=$('loc').textContent;const e=B.evade();return {a,s1,loc,e,st:B.st()}`);
    check('13이 된 문으로 들어가면 손님이 나옴', has(r.a, '규칙을 어겼다') && r.s1.en && r.s1.clock === 0, JSON.stringify(r.s1.en));
    check('손님이 나올 때 무엇을 놓쳤는지 한 줄이 먼저 나옴', r.a.findIndex((l) => l.includes('문패는 13이었다')) >= 0 && r.a.findIndex((l) => l.includes('문패는 13이었다')) < r.a.findIndex((l) => l.includes('규칙을 어겼다')), r.a.slice(0, 4).join(' / '));
    { const rest = r.a.slice(r.a.findIndex((l) => l.includes('문패는 13이었다')) + 1);
      check('처음 나올 때 손님 대사는 두 줄이고, 규칙 3은 대사 뒤 알림으로 뜸', rest.length === 2 && rest[1].startsWith('[guest') && !has(rest, '규칙 3') && r.loc.includes('규칙 3'), `${rest.join(' / ')} | ${r.loc}`); }
    check('숨어 있는 동안 손님이 옷장 앞에 서면 세기가 멈춤', !r.e.holdGrew, JSON.stringify(r.e));
    check('옷장에서 열셋까지 세면 손님이 떠남', r.e.h === 'ok' && r.e.gone && r.e.counted >= 13 && r.e.out, JSON.stringify(r.e));
  } else {
    r = await ev(`const from=G.S.an.from;B.enter('r12');const s=B.st();const l=$('loc').getBoundingClientRect(),c=$('clock').getBoundingClientRect(),st=$('stage').getBoundingClientRect();return {from,s,loc:$('loc').textContent,fit:l.right<=c.left-2&&l.left>=st.left&&l.bottom<=st.bottom,lr:Math.round(l.right),cl:Math.round(c.left)}`);
    check('1층에서 올라와 13이 된 문을 지나쳐 12호실로 가면 시계가 13분 감', r.from === 'lobby' && r.s.clock === 1 && r.s.m === 'r12', `from=${r.from} clock=${r.s.clock}`);
    check('알림에 까닭과 목표 시각이 붙고, 무대 안에서 시계와 겹치지 않음', r.loc.includes('13이 된 문을 지나쳤다') && r.loc.includes('03:26 / 03:52') && r.fit, `${r.loc} ${r.lr}/${r.cl}`);
  }
  r = await ev(`const w=B.go('r11');const p=G.S.clock;const a=B.use(8,3,'up');return {w,a,st:B.st()}`);
  check('11호실 서랍에서 퓨즈를 얻음', r.w === 'ok' && r.st.inv.includes('퓨즈'), r.w);
  r = await ev(`const w=B.go('lobby');const a=B.flush(),n=G.npcs().length;const f=B.use(8,2,'up');B.wait(2.6);const ring=B.flush();return {w,a,n,f,ring,st:B.st()}`);
  check('돌아오면 코하쿠가 없음', r.w === 'ok' && r.n === 0 && has(r.a, '프런트에 아무도 없다'), r.w);
  check('퓨즈를 끼우면 불이 켜지고 전화가 울림', r.st.P.power === 1 && r.st.F.ring === 1 && has(r.ring, '전화가 울린다'));
  r = await ev(`const a=B.use(6,4,'up');return {a,st:B.st(),vlog:G.vlog,loc:$('loc').textContent}`);
  check('전화를 받으면 우산 손님이 쫓아옴', r.st.en && r.st.F.call === 1 && ['ph_1', 'ph_2', 'ph_3', 'g_1'].every((v) => r.vlog.includes(v)), JSON.stringify(r.st.en));
  check('전화 뒤 손님 대사는 두 줄이고, 규칙 3은 알림으로 뜸', has(r.a, '[guest] 손님… 체크아웃') && !has(r.a, '규칙 3') && r.loc.includes('규칙 3'), r.loc);
  if (o.shots) { await ev(`B.wait(1.5);return 1`); await shot(`${P}07-guest`); }
  r = await ev(`B.tap('KeyX');return {mode:G.mode,loc:$('loc').textContent,en:!!G.S.en.on}`);
  check('쫓기는 동안에는 소지품을 꺼낼 수 없음', r.en && r.mode === 'play' && r.loc.includes('꺼낼 틈이 없다'), JSON.stringify(r));
  if (o.die) {
    r = await ev(`let n=0;while(n++<60*40&&G.mode==='play')B.tk(1);const fr=G.mode;B.tk(20);return {mode:fr,px:B.px(110,40,100,190)}`);
    check('잡히는 순간 손님이 화면 가운데에 크게(정수배) 그려짐', r.mode === 'freeze' && r.px.face > 600, JSON.stringify(r));
    if (o.shots || WANT_SHOTS) { shooting = true; await shot(`${P}caught-closeup`); }
    await sleep(1700);
    r = await ev(`const m0=G.mode,sv0=B.saved();B.outro();return {m0,sv0}`);
    check('잡힌 뒤 체크아웃 장면 동안에도 저장은 이미 대가를 치른 기록(장면 중 새로고침으로 피하지 못함)', r.m0 === 'outro' && r.sv0 && r.sv0.deaths === 1, JSON.stringify(r));
    await outroCheck('bad', '잡힘');
    r = await ev(`return {end:B.end(),fit:B.inside('end'),deaths:G.deaths,mode:G.mode,cpc:JSON.parse(G.cp).clock,sv:B.saved()}`);
    check('가만히 서 있으면 잡혀서 체크아웃 화면이 뜸', r.mode === 'end' && r.end.k === 'bad' && r.end.h === '체크아웃' && r.end.retry && r.end.rt === '마지막 기록에서 다시' && !r.end.ch2 && r.deaths === 1, JSON.stringify(r.end));
    check('체크아웃 화면의 마지막 인용은 잡힐 때 들린 음성(チェックアウト、完了です)과 같은 말', has(r.end.p, '"체크아웃, 되셨습니다."') && !has(r.end.p, '우산은 챙기셨나요'), r.end.p.join(' / '));
    check('체크아웃 화면에 본 엔딩 기록(1/5, 체크아웃만 이름)', r.end.rec === '본 엔딩 1/5 · 체크아웃 · ??? · ??? · ??? · ???' && r.end.on.join() === '체크아웃', r.end.rec);
    check('잡히면 저장도 대가를 치른 기록으로 바뀜(새로고침으로 대가를 피하지 못함)', r.sv && r.sv.deaths === 1 && r.sv.s.clock === Math.max(0, r.cpc - 1), JSON.stringify([r.cpc, r.sv && r.sv.s.clock, r.sv && r.sv.deaths]));
    check('체크아웃 화면이 다시 할 때의 대가(시계 13분)를 알려 줌', r.cpc === 0 ? !r.end.tag.includes('13분') : r.end.tag.includes('13분 이르다'), `${r.cpc} ${r.end.tag}`);
    check('체크아웃 화면이 무대 안에 다 들어감', r.fit);
    shooting = true;
    await shot(`${P}end-bad`);
    r = await ev(`const cp=JSON.parse(G.cp).clock;$('retry').click();B.settle();return {cp,a:B.flush(),st:B.st(),end:$('end').hidden,cp2:JSON.parse(G.cp).clock}`);
    check('마지막 기록에서 다시 하면 전화를 끊은 순간부터 바로 쫓김', r.end && r.st.mode === 'play' && r.st.F.call === 1 && !r.st.F.ring && !!r.st.en && r.st.deaths === 1 && r.st.P.power === 1 && has(r.a, '다시, 그 순간이다') && has(r.a, '젖은 발소리가 내려온다'), JSON.stringify([r.st.mode, r.st.F, r.st.en]));
    check('잡혀서 다시 하면 시계가 한 칸 더 이르고, 그 대가가 기록에도 남음', r.st.clock === Math.max(0, r.cp - 1) && r.cp2 === r.st.clock && (r.cp === 0 || has(r.a, '잡히기 전보다 13분 이르다')), `기록 ${r.cp} → ${r.st.clock}, 새 기록 ${r.cp2}`);
    retryNote = `잡혀서 다시 할 때 시계 ${r.cp} → ${r.st.clock}`;
  }
  r = await ev(`const v0=G.seen;const h=B.hide();const bars=[];for(let i=0;i<300;i++){B.tk(1);const t=$('hidebar').textContent;if(bars[bars.length-1]!==t)bars.push(t)}return {h,bars,shown:!$('hidebar').hidden,ask:B.asked.some(t=>t.includes('숨을까')),seen:+(G.seen-v0).toFixed(2)}`);
  check('손님이 있을 때 옷장에 다가가면 묻지 않고 바로 숨음', r.h === 'ok' && !r.ask, `${r.h} ask=${r.ask}`);
  check('숨는 순간 움직이면 옷장이 삐걱인다고 알려 줌', (r.bars[0] || '').includes('움직이면 옷장이 삐걱인다'), r.bars.join(' / '));
  check('옷장에 숨으면 수를 세기 시작함', r.h === 'ok' && r.shown && r.bars.some((t) => /하나|둘|셋|넷|다섯/.test(t)), `${r.h} ${r.bars.join(' / ')}`);
  check('전화 뒤 추격에서 손님이 화면에 보인 채 쫓아옴', r.seen > 0.3, `${r.seen}초`);
  await shot(`${P}08-hide`);
  r = await ev(`const seen=B.count();B.tap('KeyZ');return {n:seen.length,st:B.st(),minD:Math.round(B.minD)}`);
  check('열셋까지 세면 손님이 떠남', !r.st.en && r.st.F.fled === 1 && !r.st.hidden, JSON.stringify(r.st.en));
  r = await ev(`const p=B.push(3);const w=B.go('r12');const s0=B.st();const bed=B.bed();return {p,w,s0,bed,st:B.st()}`);
  check('규칙대로 대응해 시계를 03:52까지 밂', r.p.clock === 3 && r.w === 'ok', JSON.stringify(r.p));
  check('이불에 누우면 첫째 낮이 됨', r.st.day === 1 && r.st.mode === 'play' && has(r.bed, '아침이다'), JSON.stringify([r.st.day, r.st.mode]));
  check('첫째 밤 끝: 누우려다 규칙표 손글씨가 동생의 쪽지 글씨("우산 챙겨")와 같다는 것을 알아챔(아직 짐작)', has(r.bed, '냉장고에 붙어 있던 쪽지랑 같은 글씨야. "비 온대. 우산 챙겨."') && has(r.bed, '설마. 윤슬?') && r.bed.findIndex((l) => l.includes('냉장고')) < r.bed.findIndex((l) => l.includes('아침이다')) && r.st.P.hw === 1, r.bed.join(' / '));
  check('낮이 오고 갈 때 빈 \'…\' 줄이 없음', !r.bed.some((l) => l === '…'), r.bed.join(' / '));
  const d1a = await ev('return [B.ticks,B.lines]');

  /* ----- 첫째 낮 ----- */
  await ev(`B.want={'아침을 먹을까?':'${o.eat[0] ? '먹는다' : '사양한다'}'};return 1`);
  r = await ev(`const w=B.go('lobby');const a=B.flush();return {w,a,st:B.st()}`);
  check('낮의 프런트에 세 사람이 있음', r.w === 'ok' && r.st.npcs.sort().join() === 'cop,gran,tome' && !r.st.an, r.st.npcs.join());
  check('첫째 낮 복도에 처음 서면 낮에 둘러보라는 생각 줄이 나옴', has(r.a, '밝을 때 둘러보자'), r.a.join(' / '));
  // 낮 사람들의 눈은 주인공 쪽을 본다: 여주인(8,4) 얼굴을 주인공이 왼쪽 끝에 있을 때와 오른쪽 끝에 있을 때 견준다
  { const e = await ev(`const S=G.S,x0=S.x,y0=S.y,[cx,cy]=G.cam(),fx=8*16+8-cx-3,fy=4*16+12-cy-13;S.x=2*16+8;S.y=4*16+12;const a=B.grab(fx,fy,6,4);S.x=13*16+8;const b=B.grab(fx,fy,6,4);S.x=x0;S.y=y0;G.tick(0);return {n:B.cmp(a,b)}`);
    check('낮 사람들의 눈 점이 주인공 쪽으로 옮겨 감', e.n >= 2, JSON.stringify(e)); }
  await shot(`${P}09-day`);
  r = await ev(`const t=B.use(8,5,'up'),c=B.use(6,5,'down'),g=B.use(12,5,'up'),d=B.use(7,6,'down'),l=B.use(3,4,'up');return {t,c,g,d,l,st:B.st(),vlog:G.vlog}`);
  check('여주인이 야간 직원은 없다고 말함(음성 そんなもの, 置いておりません 대로 "그런 건 안 둡니다")', has(r.t, '그런 건 안 둡니다') && r.st.F.tome === 1 && r.vlog.includes('t_2'));
  check(o.eat[0] ? '밥을 먹으면 낮은 말이 들림' : '밥을 사양하면 낮은 말은 낱말 몇 개만 들리고 나머지는 알아듣지 못함', o.eat[0] ? has(r.t, '아무도 없어야 하거든요') && r.st.P.meals === 1 : has(r.t, '밤에는… 아무도… (나머지는 알아듣지 못했다.)') && has(r.g, '…열사흘째… 비가… 맡아…') && r.st.P.meals === 0, JSON.stringify([r.t.slice(-3), r.g]));
  check('순경과 할머니가 우산을 물음', has(r.c, '우산은 챙기셨나요') && has(r.g, '우산은 챙기셨나요') && r.st.F.cop === 1);
  check('순경 자막은 길이 뚫리는 데 사흘이라고 말함', has(r.c, '고갯길 뚫리려면 사흘은 걸립니다'), r.c.slice(0, 3).join(' / '));
  check('숙박부의 내 이름 밑으로 지워진 글씨가 비침' + (o.eat[0] ? '(밥을 먹었으면 체크인 때 흐린 뒷말이 떠오름)' : ''), has(r.l, '서리 밑으로, 먼저 적혔다가 지워진 글씨가 비친다') && (o.eat[0] ? has(r.l, '"열세 번째 줄에"였구나') : !has(r.l, '열세 번째 줄에"였구나')), r.l.join(' / '));
  check('낮의 정문은 나갈 수 없음', has(r.d, '통행금지') && r.st.mode === 'play');
  // 낮에 걸어 다니며 보는 것: 1층 우산꽂이, 화장실 거울(밤의 김 글씨 대신 손톱 글씨), 못 박힌 문 앞 마루, 낮의 벽시계
  r = await ev(`const u=B.use(13,6,'right');const v0=G.vlog.length,n0=G.notes.length;const w=B.go('bath');const a=B.flush(),vl=G.vlog.slice(v0),notes=G.notes.slice(n0);const m=B.use(2,1,'up');B.exit();const dr=B.use(12,2,'up'),k=B.use(10,2,'up');return {u,w,a,vl,notes,m,dr,k,st:B.st()}`);
  check('첫째 낮 1층 우산꽂이에 이름표 달린 검은 우산 열두 개', has(r.u, '검은 우산이 열두 개'), r.u.join(' / '));
  check('첫째 낮, 1층 사람들과 이야기한 뒤 복도에 서면 계단 아래에서 순경과 할머니의 같은 물음이 겹쳐 들림(c_3, v_1, 자막 한 줄)', r.w === 'ok' && r.vl.includes('c_3') && r.vl.includes('v_1') && r.notes.some((t) => t.includes('겹친 목소리. "우산은 챙기셨나요?"')), JSON.stringify([r.w, r.vl, r.notes]));
  check('첫째 낮 화장실 거울에는 손톱으로 긁은 별명(조사 없이)', has(r.m, '손톱으로 긁은 글씨') && has(r.m, '「리야」') && has(r.m, '윤슬이야'), r.m.join(' / '));
  check('낮에 못 박힌 문 앞 마루만 닳아 있음', has(r.dr, '반들반들 닳아 있다') && r.st.mode === 'play', r.dr.join(' / '));
  check('낮의 벽시계는 어젯밤 민 시각에 멈춰 있음', has(r.k, '낮인데도 바늘은 3시 52분에 멈춰 있다'), r.k.join(' / '));
  r = await ev(`const w=B.go('r12');const bed=B.bed();return {w,bed,st:B.st()}`);
  check('둘째 밤으로 넘어가고 시계는 이어짐', r.w === 'ok' && r.st.night === 2 && r.st.day === 0 && r.st.clock === 3 && r.st.P.power === 1, JSON.stringify([r.w, r.st.night, r.st.clock]));
  { const d = await ev('return [B.ticks,B.lines]'); sums.push(`${label}: 첫째 낮 게임 내 ${((d[0] - d1a[0]) / 60).toFixed(1)}초, 대사 ${d[1] - d1a[1]}줄`); }

  /* ----- 둘째 밤 ----- */
  r = await ev(`const w=B.go('lobby');const a=B.use(4,4,'up');return {w,a,st:B.st(),vlog:G.vlog}`);
  check('코하쿠가 웃지 않는 얼굴로 금고를 알려 줌', r.w === 'ok' && r.st.F.hint === 1 && has(r.a, '[kohaku|eerie] …14호실 금고') && has(r.a, '[kohaku|smile] 시계 소리가 나면'), r.w);
  check('코하쿠가 같은 얼굴로 아래층 종 세 번 규칙을 말하고(음성 k_n2e, したで、ベルがさんかい 대로), 한 말 목록에 남음', has(r.a, '[kohaku|eerie] …아래에서 종이 세 번 울리면, 내려오지 마세요.') && r.vlog.includes('k_n2e') && r.st.P.heard.includes('k_n2e'), r.a.filter((l) => l.startsWith('[kohaku')).join(' / '));
  if (o.tw2) {
    r = await ev(`B.exit();const back=B.go('lobby');const a=B.flush();const s1=B.st();const b1=B.use(5,4,'up');const s2=B.st();return {back,a,s1,b1,s2}`);
    check('프런트에 코하쿠가 둘 서 있음', r.back === 'ok' && r.s1.tw && r.s1.npcs.join() === 'c0,c1' && has(r.a, '둘 다 코하쿠다'), JSON.stringify(r.s1.tw));
    check('종을 한 번 치면 한쪽만 고개를 듦', r.s2.tw && r.s2.tw.up === 1 && has(r.b1, '한쪽이 고개를 들었다'));
    await shot(`${P}14-twoclerks`);
    r = await ev(`const c0=G.S.clock,real=G.S.tw.real;const a=B.use(3+real,4,'up');return {a,c0,st:B.st()}`);
    check('고개 든 쪽에 말을 걸면 시계가 감', has(r.a, '고개 든 쪽이 저예요') && r.st.clock === r.c0 + 1 && !r.st.tw && r.st.npcs.join() === 'kohaku', `clock ${r.c0}→${r.st.clock}`);
  }
  r = await ev(`const w=B.go('r14');const note=B.use(2,6,'left');B.run(6,6);B.face('up');B.tap('KeyZ');const m1=G.mode;const bad=B.pad('1111');const l1=B.flush();B.tap('KeyZ');const m2=G.mode;return {w,note,m1,bad,l1,m2}`);
  check('14호실에서 윤슬의 공책을 읽음', r.w === 'ok' && has(r.note, '웃지 않을 때만 자기 말을 한다') && has(r.note, '03시 13분'), r.w);
  check('공책에 윤슬이 비만 오면 하던 물음이 적혀 있음(별명 뒤에 조사 없음)', has(r.note, '"비만 오면 내가 물었다. 리야, 우산은 챙겼어? 한 번도 챙겨 온 적이 없다."'), r.note.join(' / '));
  check('공책 끝에 뜯긴 장과 "거울 뒤" 쪽지(윤슬의 흔적 첫째)', has(r.note, '"거울 뒤."'), r.note.slice(-3).join(' / '));
  check('"거울 뒤"를 읽은 주인공이 틀 달린 거울은 11호실에 있었다고 떠올림(단서가 갈 곳을 가리킴)', has(r.note, '틀 달린 거울은 11호실에 있었어'), r.note.slice(-2).join(' / '));
  check('틀린 번호로는 금고가 안 열림', r.m1 === 'pad' && r.bad === '1111' && has(r.l1, '열리지 않는다'), `${r.m1} ${r.bad}`);
  await shot(`${P}10-safe`);
  r = await ev(`const shown=B.pad('0313');return {shown,a:B.flush(),st:B.st()}`);
  check('0313 으로 금고를 열어 13호 열쇠를 얻음', r.shown === '0313' && r.st.inv.includes('13호 열쇠') && r.st.inv.includes('윤슬의 사진') && r.st.P.key13 === 1, r.shown);
  // 둘째 밤 윤슬의 흔적: 11호실 거울 뒤의 뜯긴 장 → 화장실 김 서린 거울의 그림
  r = await ev(`const w1=B.go('r11');const pg=B.use(6,2,'up');const w2=B.go('bath');const mi=B.use(2,1,'up');return {w1,pg,w2,mi,st:B.st()}`);
  check('11호실 거울 뒤에서 공책의 뜯긴 장을 찾음(우산 하나에 둘, 별명 뒤에 조사 없음)', r.w1 === 'ok' && has(r.pg, '거울 틀 뒤에 접힌 종이') && has(r.pg, '내 우산 아래 둘이 들어가면 리야 쪽 어깨만 젖었다.') && has(r.pg, '화장실 거울에') && !has(r.pg, '내 뒤에') && r.st.P.pg === 1, JSON.stringify([r.w1, r.pg]));
  check('화장실 거울의 "대답해 줘" 아래에 둘이 쓴 우산 그림(윤슬의 흔적 끝)', r.w2 === 'ok' && has(r.mi, '"대답해 줘"') && has(r.mi, '우산 아래 작은 사람이 둘') && r.st.P.mi === 1, JSON.stringify([r.w2, r.mi]));
  r = await ev(`const w=B.go('r13');const a=B.flush();const q=B.use(5,2,'up');return {w,a,q,st:B.st(),p13:G.plate(12)}`);
  check('문패 없던 문이 13이 되고 열쇠로 열림', r.w === 'ok' && r.p13 === '13' && has(r.a, '우산이 왜 이렇게 많아'), r.w);
  check('그림 아래 날짜가 잡힌 횟수만큼 늘어 있음', has(r.q, `날짜가 ${12 + r.st.deaths}개`), r.q.join(' / '));
  await ev(`B.run(3,4);B.face('up');return 1`);
  await shot(`${P}11-room13`);
  await ev(`B.want={'옷장 안에서 대답을 기다린다':'${o.answer ? '대답한다' : '입을 다문다'}'};B.run(1,3);B.face('up');B.tap('KeyZ');B.until('이쪽 봐');return 1`);
  await shot(`${P}12-nick`);
  r = await ev(`B.settle();return {a:B.flush(),st:B.st(),vlog:G.vlog}`);
  check('노란 우산을 집으면 옷장에서 별명을 부름(별명은 음성 없는 줄, 음성 줄 자막은 ねえ。こっち、向いて 대로)', r.st.inv.includes('노란 우산') && has(r.a, '[guest] …리야.') && has(r.a, '[guest] …저기. 이쪽 봐.') && !has(r.a, '리야. 이쪽 봐') && r.vlog.includes('g_nick'), r.a.filter((l) => l.startsWith('[guest')).join(' / '));
  if (o.answer) check('대답하면 윤슬이 말하고 손님은 나오지 않음', r.st.P.ans === 1 && !r.st.en && has(r.a, '[sis] …우산은, 챙겼어?') && r.vlog.includes('s_2'));
  else {
    check('입을 다물면 옷장에서 손님이 나옴', !r.st.P.ans && !!r.st.en && has(r.a, '검은 우산이 옷장에서 나온다'), JSON.stringify(r.st.en));
    r = await ev(`B.minD=1e9;const v0=G.seen;B.exit();const m1=G.S.m,v1=G.seen;B.enter('r12');const e=B.evade();return {m1,e,st:B.st(),r13:+(v1-v0).toFixed(2),seen:+(G.seen-v0).toFixed(2)}`);
    check('13호실에서 달아나 12호실 옷장에서 열셋을 셈', r.m1 === 'hall' && r.e.h === 'ok' && r.e.gone && r.st.mode === 'play', JSON.stringify(r.e));
    check('13호실 옷장에서 나온 손님은 처음부터 보이고, 달아나는 동안 화면에 보임', r.r13 >= 1 && r.seen >= r.r13, `13호실 ${r.r13}초, 숨기까지 ${r.seen}초`);
    gap = r.e.minD;
  }
  let p2 = null;
  r = await ev(`const v0=G.vlog.length;const p=B.push(6);const early=G.S.F.rc||0;let gate=[],goal='';if(!early){B.go('r12');gate=B.bed();goal=G.goal()}const n0=B.names.length;const w0=early?'ok':B.go('lobby');const a=B.flush(),s1=B.st(),vl=G.vlog.slice(v0);return {p,early,gate,goal,w0,a,s1,vl,names:B.names.slice()}`);
  check('둘째 밤 할당량과 13호실 뒤에는 바로 잘 수 없고 1층으로 가라는 할 일이 뜸', r.early ? true : has(r.gate, '내려가 봐야겠어') && r.goal.includes('1층에서 발소리가 여럿 난다'), JSON.stringify([r.early, r.gate, r.goal]));
  p2 = r.p;
  await shot(`${P}16-raincoats`);
  check('둘째 밤 끝: 1층에 우비 입은 마을 사람들이 말없이 서 있고, 코하쿠 자리에 여주인이 축제를 말함(t_fest)', r.w0 === 'ok' && r.s1.F.rc >= 1 && (r.early || (r.s1.npcs.filter((n) => n === 'rc').length === 6 && r.s1.npcs.includes('tome'))) && has(r.a, '전부 우비를 입었다') && has(r.a, '[tome|tome] 내일이 열사흘째 밤이네요. 축제예요.') && r.vl.includes('t_fest'), JSON.stringify([r.w0, r.early, r.s1.npcs, r.a.slice(-7)]));
  check('우비들의 마지막 물음은 마을 사람들(순경 c_3, 할머니 v_1)이 겹쳐 말함', has(r.a, '] 우산은 챙기셨나요?') && r.vl.includes('c_3') && r.vl.includes('v_1') && r.names.includes('마을 사람들'), JSON.stringify([r.vl, r.names]));
  r = await ev(`const w=B.go('r12');const bed=B.bed();return {w,bed,st:B.st()}`);
  check('시계를 04:31까지 밀고 둘째 낮이 됨', r.w === 'ok' && r.st.clock >= 6 && r.st.day === 2 && has(r.bed, '우산이 여럿 서 있는'), JSON.stringify([r.w, r.st.day, r.st.clock]));
  sums.push(`${label}: 둘째 밤 시계를 밀며 본 복도 ${p2.seen.join(' ')}`);
  const d2a = await ev('return [B.ticks,B.lines]');

  /* ----- 둘째 낮 ----- */
  await ev(`B.want={'먹을까?':'${o.eat[1] ? '먹는다' : '사양한다'}','붓과 숙박부':'${o.sign ? '서명한다' : '사양한다'}'};return 1`);
  r = await ev(`const w=B.go('lobby');const a=B.flush();const s0=B.st();const t=B.use(8,5,'up');return {w,a,s0,t,st:B.st()}`);
  check('둘째 낮에는 코하쿠가 계단 옆에 서 있음', r.w === 'ok' && r.s0.npcs.includes('kohaku') && has(r.a, '아무도 그쪽을 보지 않는다'), r.s0.npcs.join());
  if (o.expect === 'regular') {
    await outroCheck('regular', '서명');
    await chapCheck(['첫째 밤', '첫째 낮', '둘째 밤', '둘째 낮']);
    r = await ev(`return {end:B.end(),fit:B.inside('end'),mode:G.mode,P:G.S.P}`);
    check('두 번 먹고 서명하면 단골 엔딩', r.mode === 'end' && r.end.k === 'regular' && r.end.h === '단골' && r.P.meals === 2 && r.P.sign === 1, JSON.stringify(r.end));
    check('엔딩 화면이 무대 안에 다 들어감', r.fit);
    check('단골 엔딩에서도 다시 할 수 있음(둘째 낮부터 다시, 둘째 밤부터)', r.end.retry && r.end.rt === '둘째 낮부터 다시' && r.end.ch2, JSON.stringify([r.end.rt, r.end.ch2]));
    check('엔딩 화면에 본 엔딩 기록: 본 것만 이름, 못 본 것은 ???, 못 본 엔딩 귀띔 하나', r.end.rec === '본 엔딩 1/5 · ??? · 단골 · ??? · ??? · ???' && r.end.on.join() === '단골' && r.end.hint === '못 본 엔딩 하나 · 대답하고, 찢고, 돌려주었다면.' && !r.end.tag.includes('/5'), JSON.stringify([r.end.rec, r.end.hint, r.end.tag]));
    shooting = true;
    await shot(`${P}end-regular`);
    await sleep(2500);
    r = await ev(`return {log:G.endlog.slice(),vlog:G.vlog.slice(-3)}`);
    check('단골 엔딩의 마지막 물음은 순경과 할머니 목소리가 겹쳐 말함(같은 문장)', r.log.includes('village') && r.vlog.includes('c_3') && r.vlog.includes('v_1'), JSON.stringify(r));
    r = await ev(`$('retry').click();B.settle();return {a:B.flush(),st:B.st(),endt:G.endt,ch:G.ch,sv:B.saved()}`);
    check('단골 엔딩에서 다시 하면 둘째 낮 시작으로(첫 낮에 먹은 밥은 남고, 서명은 아직)', r.st.mode === 'play' && r.st.day === 2 && r.st.m === 'r12' && r.st.P.meals === 1 && !r.st.P.sign && !r.st.F.tome && r.st.clock === 6 && has(r.a, '…다시, 둘째 낮.') && r.endt === 0, JSON.stringify([r.st.day, r.st.P, r.st.F, r.endt]));
    check('장 기록은 밤과 낮마다 따로 남고, 저장도 둘째 낮', r.ch.join() === 'n1,d1,n2,d2' && r.sv && r.sv.s.day === 2, JSON.stringify([r.ch, r.sv && r.sv.s.day]));
    // 새로고침해도 저장과 본 엔딩이 남는다(새로고침 전까지 본 대사는 여기서 먼저 잰다)
    const pre = await finish();
    await C.go('index.html', metrics);
    await C.ev('const G=window.__13,$=id=>document.getElementById(id);' + BOT);
    r = await ev(`const c=$('cont');return {cont:!$('contRow').hidden,ct:c.textContent,h:c.getBoundingClientRect().height,rec:$('titleRec').hidden?'':$('titleRec').textContent,fit:B.inside('title')}`);
    check('새로고침하면 제목 화면에 이어서 단추(이름과 장)와 본 엔딩 기록이 뜸', r.cont && r.ct === '이어서 · 서리 · 둘째 낮' && r.h >= 40 && r.rec === '본 엔딩 1/5 · ??? · 단골 · ??? · ??? · ???' && r.fit, JSON.stringify(r));
    await shot(`${P}20-title-cont`, metrics.mobile ? null : '#stage');
    r = await ev(`const c=$('cont'),g=$('go'),AC='rgb(242, 178, 51)';const above=c.getBoundingClientRect().bottom<=g.getBoundingClientRect().top+1;const ca=getComputedStyle(c).backgroundColor,ga=getComputedStyle(g).backgroundColor;g.click();const armed=g.textContent,title=!$('title').hidden&&G.mode==='title',sv=B.saved();return {above,ca,ga,amberC:ca===AC,amberG:ga===AC,armed,title,sv:!!sv&&sv.s.day===2,fit:B.inside('title')}`);
    check('저장이 있으면 이어서가 새로 시작보다 위의 호박색 단추이고, 버스에서 내린다는 평범한 단추', r.above && r.amberC && !r.amberG, JSON.stringify(r));
    check('저장이 있을 때 새로 시작을 한 번 누르면 기록을 지우지 않고 한 번 더 물음', r.armed === '기록을 지우고 처음부터?' && r.title && r.sv && r.fit, JSON.stringify(r));
    r = await ev(`$('cont').click();const t1=G.line.tsp,x1=G.line.text;B.settle();const st=B.st();B.exit();B.run(21,3);const ok=B.door('right','어제와 같은 자리');return {t1,x1,st,ok,t2:G.line.tsp,x2:G.line.text,name:G.S.name,deaths:G.deaths}`);
    check('이어서 하면 저장된 판(둘째 낮, 같은 이름)으로 돌아감', r.st.mode === 'play' && r.st.day === 2 && r.st.P.meals === 1 && r.name === '서리' && r.x1.includes('빗소리가 다시 들린다'), JSON.stringify([r.st.day, r.name, r.x1]));
    check('한 번 읽은 줄은 다시 할 때 글자가 바로 찍히고, 처음 보는 줄은 그대로', r.ok && r.t2 >= 400 && r.t1 < 100, JSON.stringify([r.t1, r.t2, r.x2]));
    const post = await finish();
    return { ...post, lines: pre.lines + post.lines, ticks: pre.ticks + post.ticks };
  }
  check('여주인이 서명을 권함', has(r.t, '숙박부에 직접 서명') && r.st.mode === 'play' && r.st.F.tome === 1);
  r = await ev(`return {faces:B.faces,vn:!$('vn').hidden,bg:$('vn').dataset.bg}`);
  check('여주인과 순경도 그림으로 나옴', ['tome', 'tome-cold', 'cop'].every((f) => r.faces.includes(f)), r.faces.join(','));
  check('마을 사람 대화가 끝나면 그림이 닫힘', !r.vn, JSON.stringify(r));
  r = await ev(`const c=B.use(6,5,'down'),g=B.use(12,5,'up');B.run(1,3);B.face('up');B.tap('KeyZ');B.until('우산이 없거든요');const day=$('vn').dataset.day,f=B.face1();B.settle();return {c,g,k:B.flush(),day,f,st:B.st(),vlog:G.vlog.slice(-12)}`);
  check('순경이 휴대폰을 돌려줌', has(r.c, '충전 다 됐습니다') && has(r.c, '윤슬이 아니라, 나다'));
  { const meals = o.eat[0] + o.eat[1];
    check('둘째 낮의 할머니는 같은 인사 뒤에 작년 노란 우산 아가씨 이야기를 하다 끊고 계단 옆을 봄(새 음성 v_3, きいろい傘のおじょうさん 대로)' + (meals ? '' : '. 밥을 안 먹었으면 낱말 몇 개만 들림'), has(r.g, '우산은 챙기셨나요') && r.vlog.includes('v_3') && (meals ? has(r.g, '[gran|gran] 작년 노란 우산 아가씨도요, 열사흘째 밤에 우산을 두고 갔어요. 노란 건 아직, 아무도…') : has(r.g, '…작년… 노란… 우산… (나머지는 알아듣지 못했다.)') && !has(r.g, '두고 갔어요')) && has(r.g, '다들 외면하는 계단 옆을, 할머니만 보고 있다') && !has(r.g, '창밖의 비를 본다'), r.g.join(' / ')); }
  check('낮의 코하쿠는 웃지 않고 찢는 법을 알려 줌', r.day === '1' && r.f === 'eerie' && has(r.k, '본인만 찢을 수 있어요') && has(r.k, '가게 두세요') && r.st.F.kd === 1, `${r.day} ${r.f}`);
  check('낮의 코하쿠가 그림자 둘 규칙을 말하고(음성 k_d2f, 影がふたつ 대로), 한 말 목록에 남음', has(r.k, '[kohaku|eerie] 그림자가 둘이면, 열셋 셀 동안 움직이지 마세요.') && r.st.P.heard.includes('k_d2f'), r.k.filter((l) => l.startsWith('[kohaku')).join(' / '));
  // 둘째 낮에 걸어 다니며 보는 것과 따라온 순경
  r = await ev(`const u=B.use(13,6,'right');B.exit();const a=B.flush(),hn=G.npcs().map(n=>n.id+'@'+n.x+','+n.y),fol=G.S.F.fol;B.run(12,3);B.face('left');return {u,a,hn,fol}`);
  await shot(`${P}17-follow`);
  r = { ...r, ...(await ev(`const ct=B.use(7,2,'down');const w1=B.go('bath');const m=B.use(2,1,'up');const w2=B.go('r12');const fol2=G.S.F.fol;const win=B.use(3,2,'up');B.exit();const g=B.flush(),hn2=G.npcs().map(n=>n.id);B.enter('r12');B.flush();return {ct,w1,m,w2,fol2,win,g,hn2,st:B.st(),vlog:G.vlog.slice(-3),en:!!G.S.en.on}`)) };
  check('둘째 낮 우산꽂이의 검은 우산이 열세 개가 되고 새 우산 이름표는 비어 있음', has(r.u, '열세 개가 되었다') && has(r.u, '이름표가 비어 있다'), r.u.join(' / '));
  check('휴대폰을 돌려받고 복도에 오르면 순경이 12호실 문 앞에 먼저 와 서 있음', r.fol === 1 && r.hn.join() === 'cop@7,3' && has(r.a, '순경이 12호실 문 앞에 서 있다'), JSON.stringify([r.fol, r.hn, r.a]));
  check('문 앞의 순경에게 말을 걸면 같은 물음(c_3)만 하고 내 방 문을 봄, 쫓아오지 않음', has(r.ct, '[cop|cop] 우산은 챙기셨나요?') && has(r.ct, '내 방 문을 보고 있다') && !r.en, r.ct.join(' / '));
  check('둘째 낮 화장실 거울의 손톱 글씨는 비누로 지워져 있음', r.w1 === 'ok' && has(r.m, '비누로 문질러') && !has(r.m, '「리야」'), JSON.stringify([r.w1, r.m]));
  check('12호실에 들어가면 순경은 사라지고 문 앞에 젖은 구두 자국만 남음', r.w2 === 'ok' && r.fol2 === 2 && !r.hn2.includes('cop') && has(r.g, '젖은 구두 자국만 남았다'), JSON.stringify([r.fol2, r.hn2, r.g]));
  check('둘째 낮 12호실 창밖에는 축제 준비로 펼친 검은 우산들', has(r.win, '검은 우산이 줄지어 펼쳐져 있다'), r.win.join(' / '));
  r = await ev(`const w=B.go('r12');const bed=B.bed();return {w,bed,st:B.st()}`);
  check('셋째 밤이 시작됨', r.st.night === 3 && r.st.clock === 6 && r.st.mode === 'play', JSON.stringify([r.st.night, r.st.clock]));
  { const d = await ev('return [B.ticks,B.lines]'); sums.push(`${label}: 둘째 낮 게임 내 ${((d[0] - d2a[0]) / 60).toFixed(1)}초, 대사 ${d[1] - d2a[1]}줄`); }
  check('셋째 밤 첫머리에 규칙표 맨 아래 줄이 말랐다고 알려 줌', has(r.bed, '번져 있던 줄이 밤새 말라'), r.bed.slice(-4).join(' / '));
  r = await ev(`B.tap('KeyX');const m=G.mode,h=$('heard'),t=[...$('heardL').children].map(li=>li.textContent);const fs=[...h.querySelectorAll('li,span')].map(e=>parseFloat(getComputedStyle(e).fontSize));return {m,shown:!h.hidden,t,fs,ids:G.S.P.heard.slice(),rlast:$('rlast').textContent}`);
  check('노란 우산을 집은 뒤 규칙표 맨 아래 줄의 뒷말이 읽힘(우산을 돌려 달라는 부탁)', r.rlast.includes('그 사람의 우산을 돌려주세요') && r.rlast.includes('마르면서 읽힌다'), r.rlast);
  check('소지품 창에 코하쿠가 한 말이 남음(계단, 시계를 가게 두라는 말)', r.m === 'inv' && r.shown && r.t.some((x) => x.includes('계단이 열세 단이면')) && r.t.some((x) => x.includes('가게 두세요')) && new Set(r.ids).size === r.ids.length, JSON.stringify(r.t));
  check('코하쿠가 한 말에는 웃는다/웃지 않는다 꼬리표 없이 얼굴만 짧게 적힘', r.t.every((x) => !x.includes('웃')) && r.fs.every((v) => v >= 12), JSON.stringify(r.fs));
  await ev(`B.tap('KeyX');return 1`);

  /* ----- 셋째 밤 ----- */
  r = await ev(`const bed=B.bed();B.exit();const a=B.flush();return {bed,a,p:[2,7,12,17].map(G.plate)}`);
  check('셋째 밤은 잘 수 없고 문패가 전부 13', has(r.bed, '자면 안 돼') && r.p.join() === '13,13,13,13' && has(r.a, '문패가 전부 13이다'), r.p.join());
  await ev(`B.run(9,3);B.face('up');return 1`);
  await shot(`${P}13-night3`);
  r = await ev(`const w=B.go('lobby');const s1=B.st();const b=B.use(5,4,'up');const real=G.S.tw?G.S.tw.real:-1;return {w,s1,b,real,up:G.S.tw&&G.S.tw.up}`);
  check('셋째 밤 프런트에는 코하쿠가 둘', r.w === 'ok' && r.s1.npcs.join() === 'c0,c1' && r.up === 1, r.s1.npcs.join());
  if (!o.tw2) await shot(`${P}14-twoclerks`);
  r = await ev(`const a=B.use(${3}+G.S.tw.real,4,'up');const k=B.use(4,4,'up');return {a,k,st:B.st()}`);
  check('진짜 코하쿠가 첫 버스 시각을 알려 줌', r.st.clock === 7 && has(r.k, '5시 10분. 첫 버스 시각이에요'), `clock=${r.st.clock}`);
  r = await ev(`const p=B.push(9);B.wait(1.6);const a=B.flush();return {p,a,st:B.st()}`);
  check('시계를 05:10까지 밀면 버스 소리가 남', r.p.clock === 9 && has(r.a, '첫 버스야') && (!r.st.an || !!r.st.en), JSON.stringify(r.p));
  sums.push(`${label}: 셋째 밤 시계를 밀며 본 복도 ${r.p.seen.join(' ')}`);
  check('버스 소리 뒤의 할 일이 지금 선 곳에 맞음', r.st.m === 'lobby' ? has(r.a, '코하쿠에게 가 봐야 한다') && !has(r.a, '1층으로 내려가야') : has(r.a, '1층으로 내려가야 한다'), r.st.m);
  let late = r.a;
  r = await ev(`return B.finale()`);
  late = late.concat(r.a);
  check('셋째 밤 5시 10분 뒤 마지막 추격: 계단 쪽에서 손님이 나옴(일본어 음성 g_b4)', (r.trig === 'hall' || r.trig === 'lobby') && r.last === 1 && !!r.s.en && has(late, '[guest] 13호실로 돌아가셔야죠.') && r.vlog.includes('g_b4') && has(late, r.trig === 'lobby' ? '계단에서 젖은 발소리가 내려온다' : '계단 아래에서 젖은 발소리가 올라온다'), JSON.stringify([r.trig, r.last, r.s.en]));
  check('마지막 추격에서 손님이 화면에 보이고, 옷장에서 열셋을 세면 끝남', r.seen > 0 && r.e && r.e.gone && r.e.out && !r.e.holdGrew, JSON.stringify([r.seen, r.e]));
  sums.push(`${label}: 마지막 추격은 ${r.trig === 'hall' ? '복도' : '1층'}에서, 손님이 보인 시간 ${r.seen}초` + (r.e && r.e.hold ? `, 옷장 앞에 선 시간 ${(r.e.hold / 60).toFixed(1)}초` : ''));
  await ev(`B.want={'숙박부 열세 번째 줄':'${o.tear ? '찢는다' : '그대로 둔다'}','손에 노란 우산이 있다':'${o.give ? '우산을 건넨다' : '건네지 않는다'}','정문 빗장':'나간다'};return 1`);
  r = await ev(`const w=B.go('lobby');const a=B.flush();const s0=B.st();const k=B.use(4,4,'up');const l=B.use(3,4,'up');return {w,a,s0,k,l,st:B.st()}`);
  late = late.concat(r.a);
  check('코하쿠가 숙박부를 내어 줌', r.w === 'ok' && r.st.F.fin === 1 && has(r.k, '숙박부는 여기 둘게요'), r.w);
  check(o.tear ? '숙박부에서 내 이름을 찢음' : '숙박부를 그대로 둠', o.tear ? r.st.P.torn === 1 && has(r.l, '코하쿠.') : !r.st.P.torn);
  { const q = await ev(`return B.asked.filter(t=>t.includes('숙박부 열세 번째 줄'))`);
    check(o.sign ? '서명했으면 숙박부 질문에 내 손글씨가 같이 보임' : '서명하지 않았으면 숙박부 질문에 내 손글씨가 없음', q.length === 1 && (o.sign ? q[0].includes('그 아래 내 손글씨') : !q[0].includes('손글씨')), q.join(' / ')); }
  check(o.tear ? '숙박부를 찢으면 프런트의 종이 저절로 울림' : '숙박부를 받은 직후에는 종이 아직 울리지 않음', o.tear ? r.st.F.bellN === 1 && has(r.l, o.answer ? '(종이 울리기 전에, 라고 했어.)' : '(아무도 치지 않았는데.)') : !r.st.F.bellN, JSON.stringify([r.st.F.bellN, r.l.slice(-2)]));
  if (o.answer) {
    check('대답했다면 정문 옆에 우산 쓴 사람이 서 있음', r.s0.npcs.includes('sis') && has(late, '쫓아오지 않는다'), r.s0.npcs.join());
    await ev(`B.run(8,6);B.face('up');return 1`);
    await shot(`${P}15-dawn`);
    r = await ev(`const s=B.use(9,6,'up');return {s,st:B.st()}`);
    { const f = await ev(`return B.faces`);
      check(o.give ? '우산 쓴 사람은 가린 얼굴로 나오고, 우산을 건네면 얼굴이 보임' : '우산 쓴 사람은 가린 얼굴로만 나옴', f.includes('sis-hidden') && (o.give ? f.includes('sis-face') : !f.includes('sis-face')), f.join(',')); }
    check(o.give ? '노란 우산을 건네면 윤슬이 알아봄' : '우산을 건네지 않음', o.give ? r.st.P.gave === 1 && !r.st.inv.includes('노란 우산') && has(r.s, '[sis|sis-face] …리야.') && has(r.s, '[sis|sis-face] …와 줬구나.') && !has(r.s, '왔구나') : !r.st.P.gave && r.st.inv.includes('노란 우산'), JSON.stringify({s:r.s,P:r.st.P,inv:r.st.inv,m:r.st.mode}));
  } else check('대답하지 않았다면 정문 옆에 아무도 없음', !r.s0.npcs.includes('sis'));
  r = await ev(`B.use(7,6,'down');return {end:B.end(),fit:B.inside('end'),mode:G.mode,over:B.over,lines:B.lines,endt:G.endt}`);
  const endt0 = r.endt;
  const NAMES = { rain: '비 그침', bus: '아침 버스', umbrella: '우산' };
  check(`정문을 나서면 ${NAMES[o.expect]} 엔딩`, r.mode === 'end' && r.end.k === o.expect && r.end.h === NAMES[o.expect], JSON.stringify(r.end));
  await outroCheck(o.expect, '정문');
  await chapCheck(['첫째 밤', '첫째 낮', '둘째 밤', '둘째 낮', '셋째 밤']);
  check('엔딩 화면이 무대 안에 다 들어감', r.fit);
  check('셋째 밤 엔딩에서도 숙박부를 받은 때(05:10)부터 다시 할 수 있고, 둘째 밤부터도 고를 수 있음', r.end.retry && r.end.rt === '셋째 밤 05:10부터 다시' && r.end.ch2, JSON.stringify([r.end.rt, r.end.ch2]));
  { const seen = (o.die ? ['체크아웃'] : []).concat(NAMES[o.expect]);
    check(`본 엔딩 기록이 ${seen.length}/5 이고 본 엔딩만 이름이 보임`, r.end.rec.startsWith(`본 엔딩 ${seen.length}/5 · `) && r.end.on.join() === seen.join() && (r.end.rec.match(/\?\?\?/g) || []).length === 5 - seen.length && !!r.end.hint, JSON.stringify([r.end.rec, r.end.hint])); }
  if (o.expect === 'bus') {
    const cookie = !o.answer && !o.tear;
    check(cookie ? '대답도 찢기도 하지 않고 나온 아침 버스는 다음 장마의 인사로 끝남(서명했으면 마르지 않은 손글씨)' : '대답한 아침 버스에는 다음 장마 장면이 없음', cookie ? has(r.end.p, '다음 장마. "어서 오세요. 늦은 시간에 오셨네요, 손님."') && has(r.end.p, '고개를 넘자 비가 그쳤다') && (o.sign ? has(r.end.p, '아직 마르지 않았다') : true) : !has(r.end.p, '다음 장마'), r.end.p.join(' / '));
  }
  shooting = true;
  await shot(`${P}end-${o.expect}`);
  if (o.expect === 'bus' && !o.answer && !o.tear) {
    await sleep(2900);
    r = await ev(`return G.endlog.slice()`);
    check('다음 장마의 인사는 체크인 때의 음성(greet)으로 들림', r.includes('greet'), r.join());
  }
  if (o.expect === 'rain') {
    check('비 그침: 종 세 번은 장면에서 울렸으므로 카드에서는 마지막 목소리(bell3)만 남음', endt0 === 1, String(endt0));
    // 엔딩에서 다시: 종소리 타이머는 꺼지고, 숙박부를 받은 때로 돌아가 이번엔 찢지 않고 나가면 우산 엔딩
    r = await ev(`const n0=G.endlog.length,t0=G.endt;$('retry').click();B.settle();const a=B.flush(),st=B.st(),endt=G.endt;return {n0,t0,a,st,endt,ch:G.ch}`);
    await sleep(4600);
    const late2 = await ev(`return G.endlog.slice(${r.n0})`);
    check('엔딩에서 다시 하면 엔딩 화면의 종과 목소리 타이머가 모두 꺼짐', r.t0 >= 1 && r.endt === 0 && late2.length === 0, JSON.stringify([r.t0, r.endt, late2]));
    check('비 그침에서 다시 하면 숙박부를 받은 때로(찢기 전, 건네기 전, 노란 우산은 손에)', r.st.mode === 'play' && r.st.night === 3 && r.st.clock === 9 && r.st.F.fin === 1 && !r.st.P.torn && !r.st.P.gave && r.st.inv.includes('노란 우산') && has(r.a, '…다시, 셋째 밤. 복도 시계는 5시 10분.') && r.ch.join() === 'n1,d1,n2,d2,n3,f3', JSON.stringify([r.st.F, r.st.P, r.ch]));
    r = await ev(`B.want={'정문 빗장':'나간다'};B.use(7,6,'down');return {end:B.end(),mode:G.mode}`);
    check('다시 한 판에서 숙박부를 그대로 두고 나가면 우산 엔딩, 본 엔딩 기록은 2/5', r.mode === 'end' && r.end.k === 'umbrella' && r.end.rec === '본 엔딩 2/5 · ??? · ??? · ??? · 우산 · 비 그침', JSON.stringify(r.end));
    await outroCheck('umbrella', '다시 한 판');
  }
  if (o.ch2) {
    r = await ev(`const d=G.deaths;$('ch2').click();B.settle();return {a:B.flush(),st:B.st(),d,ch:G.ch,cp:JSON.parse(G.cp).night}`);
    check('둘째 밤부터 다시 하면 별명에 대답하기 전(둘째 밤 03:52, 노란 우산 없음)으로 돌아감', r.st.mode === 'play' && r.st.night === 2 && r.st.day === 0 && r.st.clock === 3 && !r.st.P.ans && !r.st.inv.includes('노란 우산') && r.st.deaths === r.d && has(r.a, '…다시, 둘째 밤이다.') && r.ch.join() === 'n1,d1,n2' && r.cp === 2, JSON.stringify([r.st.night, r.st.clock, r.st.P, r.ch]));
  }
  if (mob) {
    // 폰 세로 화면에서 다섯 엔딩 카드(가장 긴 문장 조합)와, 기록이 있는 제목 화면이 무대 안에 다 들어가는지
    r = await ev(`const S=G.S,out={};Object.assign(S.P,{ans:0,torn:0,sign:1});G.showEnd('bus');out.bus0=B.inside('end');Object.assign(S.P,{ans:1,torn:1,gave:0});G.showEnd('bus');out.bus1=B.inside('end');
      for(const k of ['bad','regular','umbrella','rain']){G.showEnd(k);out[k]=B.inside('end')}out.rec=$('endRec').textContent;out.hint=$('endHint').hidden;
      $('again').click();out.title=B.inside('title');out.cont=!$('contRow').hidden;out.trec=!$('titleRec').hidden;return out`);
    check('폰에서 다섯 엔딩 카드가 가장 긴 문장으로도 무대 안에 다 들어감', r.bus0 && r.bus1 && r.bad && r.regular && r.umbrella && r.rain, JSON.stringify(r));
    check('다섯 엔딩을 다 보면 기록이 5/5 이고 귀띔은 사라짐', r.rec === '본 엔딩 5/5 · 체크아웃 · 단골 · 아침 버스 · 우산 · 비 그침' && r.hint, r.rec);
    check('폰에서 이어서 단추와 본 엔딩 기록이 있는 제목 화면도 무대 안에 다 들어감', r.title && r.cont && r.trec, JSON.stringify(r));
  }
  return finish();
}
async function finish() {
  const r = await ev(`return {over:B.over,lines:B.lines,ticks:B.ticks,names:B.names}`);
  check('대사가 상자 안에 다 들어감', r.over.length === 0, `${r.over.length}/${r.lines}줄: ${r.over.slice(0, 3).join(' / ')}`);
  return r;
}

// 이상 현상을 하나씩, 맞게 대응할 때와 틀리게 대응할 때와 되돌아갈 때를 다 본다. 상태를 직접 맞춰 놓고 확인한다.
// 기본 상태: 둘째 밤, 시계 4(04:05, 할당량 6), 할 일은 14호실 금고. 12호실에서 복도로 나온 참이다.
const MD = ['steps', 'clock', 'twin', '', 'call', 'door13', 'plant', 'stairs13'];
// 새로 더한 종류의 표: 0 끊기지 않는 발자국(함정), 1 아래층 종 세 번, 2 한 뼘 열린 13호 문, 3 가는 시계와 발자국, 4 그림자 둘, 5 빈 복도, 6 발자국, 7 가는 시계
const MD2 = ['stepsby', 'bell3', 'ajar', 'clash', 'shadow', '', 'steps', 'clock'];
async function matrix(label, metrics) {
  shooting = false;
  await begin(label, metrics, '', '', { chapSkip: 1 });
  const mkSetup = (deck) => `const D=${JSON.stringify(deck)};const Z=(i,c,n,F,P,stop)=>{const S=G.S;S.night=n||2;S.day=0;S.clock=c==null?4:c;S.P.light=1;S.P.power=1;S.P.met=1;S.P.key13=0;S.inv=['손전등','심야 숙박 안내','11호 열쇠'];S.F={vh:1,vl:1,hint:1,tw:1,k11:1};S.en={on:false};S.an=null;S.tw=null;S.jr=0;S.ja=null;if(S.hidden){B.tap('KeyZ')}if(S.m==='hall')B.enter('r12');else if(S.m!=='r12'){B.exit();G.S.an=null;B.enter('r12')}S.deck=D.slice();S.pass=i;S.clock=c==null?4:c;S.an=null;S.jr=0;S.ja=null;S.en={on:false};Object.assign(S.F,F||{});Object.assign(S.P,P||{});B.flush();if(stop)return B.exit(stop);B.exit();return G.S.an};`;
  const setup = mkSetup(MD), setup2 = mkSetup(MD2);
  // st 는 쓸 표(setup 또는 setup2), za 는 Z 에 더 넘길 인자(시계, 밤, F, P)
  const one = async (name, idx, type, why, miss, wrong, right = `B.enter('bath')`, st = setup, za = '', c0 = 4) => {
    let r = await ev(`${st}const a=Z(${idx}${za});${right};const s=B.st();return {a,s,loc:$('loc').textContent}`);
    check(`${name}: 나타남`, (r.a ? r.a.t : '') === type, JSON.stringify(r.a));
    check(`${name}: 규칙대로 앞으로 가면 시계가 13분 감`, r.s.clock === c0 + 1 && !r.s.en, `clock=${r.s.clock} en=${JSON.stringify(r.s.en)}`);
    check(`${name}: 알림에 까닭이 붙음`, r.loc.includes(why), r.loc);
    r = await ev(`${st}Z(${idx}${za});G.save();${wrong};const s=B.st();const cp=JSON.parse(G.cp).clock;const a=B.flush();const e=s.en?B.evade():null;return {s,cp,a,e,after:B.st()}`);
    check(`${name}: 어기면 손님이 나오고 시계가 13분 되돌아감`, !!r.s.en && r.s.clock === c0 - 1, `clock=${r.s.clock} en=${JSON.stringify(r.s.en)}`);
    check(`${name}: 놓친 것을 한 줄로 알려 줌`, has(r.a, miss), r.a.slice(0, 3).join(' / '));
    check(`${name}: 되돌아간 시계는 기록에도 남음(잡히는 쪽이 이득이 아님)`, r.cp === c0 - 1, `기록 ${r.cp}`);
    check(`${name}: 손님은 옷장에서 열셋을 세면 떠남`, r.e && r.e.h === 'ok' && r.e.gone && r.after.mode === 'play', JSON.stringify(r.e));
    r = await ev(`${st}Z(${idx}${za});B.enter('r12');const s=B.st();return {s,loc:$('loc').textContent}`);
    check(`${name}: 나온 방으로 되돌아가면 손님 없이 시계는 그대로`, r.s.clock === c0 && !r.s.en && r.loc.includes('되돌아왔다'), `clock=${r.s.clock} ${r.loc}`);
    return r;
  };
  let r = await ev(`${setup}const a=Z(0);return {a,goal:G.goal()}`);
  check('젖은 발자국: 지금 할 일이 가리키는 방(14호실) 앞에서 끊김', r.a && r.a.t === 'steps' && r.a.to === 'r14', JSON.stringify(r));
  await one('젖은 발자국', 0, 'steps', '발자국이 끊긴 방을 피했다', '발자국이 끊겨 있었다', `B.enter('r14')`);
  r = await ev(`${setup}const a=Z(2);const p=[2,7,12,17].map(G.plate);return {a,p}`);
  check('문패 13: 지금 할 일이 가리키는 14호 문패만 13으로 바뀜', r.a && r.a.t === 'twin' && r.a.to === 'r14' && r.p.join() === '11,12,,13', r.p.join());
  await one('문패 13', 2, 'twin', '13이 된 문을 지나쳤다', '문패는 13이었다', `B.enter('r14')`);
  r = await ev(`${setup}B.want={};Z(4);const a=B.flush();const s=B.st();return {a,s,vlog:G.vlog,loc:$('loc').textContent}`);
  check('부르는 목소리: 입을 다물면 시계가 13분 감', has(r.a, '거기 계세요') && r.s.clock === 5 && !r.s.en && r.vlog.includes('k_call') && has(r.a, '규칙 2의 앞 문장') && r.loc.includes('대답하지 않았다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}B.want={'목소리가 대답을':'대답한다'};Z(4);B.want={};const s=B.st();const e=s.en?B.evade():null;return {s,e,after:B.st()}`);
  check('부르는 목소리: 대답하면 손님이 나오고 시계가 13분 되돌아감', !!r.s.en && r.s.clock === 3 && r.e && r.e.gone, JSON.stringify([r.s.clock, r.s.en, r.e]));
  r = await ev(`${setup}const ok=Z(4,4,2,null,null,'목소리가 대답을');const sel0=G.line.sel,opts=G.line.opts;B.tap('KeyZ');const still=G.mode==='msg'&&!!G.line.opts;$('choices').children[0].click();const still2=G.mode==='msg'&&!!G.line.opts;B.tk(24);B.tap('KeyZ');B.settle();return {ok,sel0,opts,still,still2,s:B.st()}`);
  check('부르는 목소리: 커서가 입을 다문다에 놓인 채 뜸', r.ok && r.opts && r.opts[r.sel0] === '입을 다문다', JSON.stringify([r.ok, r.sel0, r.opts]));
  check('선택지가 뜬 직후에는 조사 키를 눌러도, 단추를 눌러도 골라지지 않음', r.still && r.still2, JSON.stringify([r.still, r.still2]));
  check('잠깐 뒤 조사 키를 누르면 커서 자리(입을 다문다)가 골라짐', r.s.clock === 5 && !r.s.en, `clock=${r.s.clock}`);
  r = await ev(`${setup}B.want={'목소리가 대답을':'대답한다'};Z(4,7,3);B.want={};const a=B.flush();const s=B.st();return {a,s,loc:$('loc').textContent}`);
  check('부르는 목소리(셋째 밤): 끼워 넣은 뒷문장을 깨고 대답하면 손님 없이 시계가 감', r.s.clock === 8 && !r.s.en && has(r.a, '잉크가 다른 쪽') && r.loc.includes('끼워 넣은 줄을 깼다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}B.want={};Z(4,7,3);const s=B.st();return {s,loc:$('loc').textContent}`);
  check('부르는 목소리(셋째 밤): 입을 다물면 손님은 없지만 시계도 그대로', r.s.clock === 7 && !r.s.en, `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}const a=Z(5);const p=G.plate(12);return {a,p}`);
  check('없던 13호 문: 문패 없는 문에 13이 붙음', r.a && r.a.t === 'door13' && r.p === '13', `${JSON.stringify(r.a)} ${r.p}`);
  await one('없던 13호 문', 5, 'door13', '없던 13호 문을 지나쳤다', '손잡이를 잡지 말고', `B.run(12,2);B.face('up');B.tap('KeyZ');B.settle()`);
  await one('열세 단 계단', 7, 'stairs13', '열세 단 계단을 피했다', '열세 단이었다', `B.enter('lobby')`);
  r = await ev(`${setup}Z(7);G.S.an.from='lobby';B.enter('lobby');const s=B.st();const e=s.en?B.evade():null;return {s,e}`);
  check('열세 단 계단: 1층에서 올라왔어도 되돌아 내려가면 위반', !!r.s.en && r.s.clock === 3 && r.e && r.e.gone, JSON.stringify([r.s.clock, r.s.en]));
  r = await ev(`${setup}const a=Z(1);B.enter('r12');const s=B.st();return {a,s,loc:$('loc').textContent}`);
  check('가는 시계: 나타남', r.a && r.a.t === 'clock' && r.a.from === 'r12', JSON.stringify(r.a));
  check('가는 시계(둘째 밤): 규칙표대로 나온 방으로 돌아가면 시계가 13분 감', r.s.clock === 5 && !r.s.en && r.loc.includes('가는 시계를 보고 돌아왔다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}Z(1);B.enter('bath');const s=B.st();const a=B.flush();const e=s.en?B.evade():null;return {s,a,e}`);
  check('가는 시계(둘째 밤): 돌아가지 않으면 손님이 나오고 시계가 13분 되돌아감', !!r.s.en && r.s.clock === 3 && has(r.a, '복도 시계가 가고 있었다') && r.e && r.e.gone, JSON.stringify([r.s.clock, r.s.en, r.e]));
  r = await ev(`${setup}Z(1,7,3);B.enter('bath');const s=B.st();return {s,loc:$('loc').textContent}`);
  check('가는 시계(셋째 밤): 코하쿠 말대로 가게 두면 시계가 13분 감', r.s.clock === 8 && !r.s.en && r.loc.includes('시계가 가게 두었다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}Z(1,7,3);B.enter('r12');const s=B.st();return {s,loc:$('loc').textContent}`);
  check('가는 시계(셋째 밤): 규칙표대로 돌아가면 13분 되돌아감', r.s.clock === 6 && !r.s.en && r.loc.includes('되돌아갔다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}const a=Z(3);B.enter('r12');const s=B.st();return {a,s,loc:$('loc').textContent}`);
  check('아무 일 없는 복도: 나온 방으로 되돌아가면 시계가 그대로', r.a && r.a.t === 'none' && r.s.clock === 4 && !r.s.en && r.loc.includes('되돌아왔다'), `${JSON.stringify(r.a)} clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}Z(3);B.enter('bath');const s=B.st();return {s,loc:$('loc').textContent}`);
  check('아무 일 없는 복도: 앞으로 나아가면 시계가 13분 감', r.s.clock === 5 && !r.s.en && r.loc.includes('복도는 평소와 같았다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}const a=Z(6);const t=B.use(2,3,'left');B.enter('r12');const s=B.st();return {a,t,s}`);
  check('화분 함정: 죽은 화분에 잎이 돋아 있음', r.a && r.a.t === 'plant' && has(r.t, '새 잎이 돋아 있다'), JSON.stringify([r.a, r.t]));
  check('화분 함정: 겁먹고 되돌아가면 시간만 잃음', r.s.clock === 4 && !r.s.en, `clock=${r.s.clock}`);
  r = await ev(`${setup}Z(6);B.enter('bath');const s=B.st();return {s}`);
  check('화분 함정: 그냥 지나가면 시계가 13분 감', r.s.clock === 5 && !r.s.en, `clock=${r.s.clock}`);
  // 할 일이 12호실(눕기)을 가리키는 때: 둘째 밤 끝의 우비들(F.rc)까지 본 뒤. 보기 전에는 할 일이 1층이다.
  r = await ev(`${setup}const a=Z(2,6,2,{},{key13:1});const p=[2,7,12,17].map(G.plate);B.enter('bath');const s=B.st();return {a,p,s,loc:$('loc').textContent,g:G.goal()}`);
  check('할당량을 채운 뒤에도 남은 일(13호실)이 있으면 이상 현상이 나옴', r.a && r.a.t === 'twin' && r.a.to === 'r14' && r.p[3] === '13' && r.g.includes('13호'), `${JSON.stringify(r.a)} ${r.p.join()} ${r.g}`);
  check('할당량 뒤 맞힌 대응은 시계는 이미 다 갔지만 규칙은 지켰다고 알림', r.s.clock === 6 && !r.s.en && r.loc.includes('이미 다 갔다') && r.loc.includes('규칙은 지켰다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup}Z(2,6,2,{},{key13:1});B.enter('r14');const s=B.st();const e=s.en?B.evade():null;return {s,e}`);
  check('할당량 뒤 위반은 손님만 부르고 시계는 할당량 아래로 안 내려감', !!r.s.en && r.s.clock === 6 && r.e && r.e.gone, JSON.stringify([r.s.clock, r.s.en, r.e]));
  r = await ev(`${setup}const a=Z(2,6,2,{r13:1,rc:2},{key13:1});const p=[2,7,12,17].map(G.plate),g=G.goal();B.enter('r12');const s=B.st();return {a,p,g,s,loc:$('loc').textContent}`);
  check('할당량을 채우고 남은 일이 잠자리(12호실)뿐이면 복도는 조용함(이상 현상 없이 바로 12호실로)', r.a === null && r.p[0] === '11' && r.p[1] === '12' && r.p[3] === '14' && r.g.includes('이불') && r.s.clock === 6 && !r.s.en && r.s.m === 'r12', JSON.stringify([r.a, r.p, r.g, r.s.clock, r.loc]));
  r = await ev(`${setup}const a=Z(7,9,3,{dawn:1,last:1,vf:1},{key13:1});B.enter('lobby');const s=B.st();return {a,s}`);
  check('셋째 밤 5시 10분 뒤(마지막 추격 뒤)의 복도는 조용해서 프런트까지 막힘없이 감', r.a === null && r.s.m === 'lobby' && !r.s.en && r.s.clock === 9, JSON.stringify([r.a, r.s.m, r.s.en, r.s.clock]));
  r = await ev(`${setup}Z(3);B.go('lobby');const c1=G.S.clock;const b=[B.use(5,4,'up'),B.use(5,4,'up'),B.use(5,4,'up')];const s=B.st();const e=s.en?B.evade():null;return {c1,b:b.flat(),s,e}`);
  check('종을 세 번 치면 손님이 나오고 시계가 13분 되돌아감', has(r.b, '깜짝이야') && has(r.b, '듣고 있어요') && has(r.b, '세 번째 종소리는 나지 않았다') && has(r.b, '종은 두 번까지였다') && !!r.s.en && r.s.clock === r.c1 - 1 && r.e && r.e.gone, JSON.stringify([r.c1, r.s.clock, r.s.en, r.e]));
  r = await ev(`${setup}Z(3);G.S.F.tw=0;B.go('lobby');const c1=G.S.clock;const real=G.S.tw?G.S.tw.real:-1;const a=B.use(3+(1-real),4,'up');const s=B.st();const e=s.en?B.evade():null;return {c1,real,a,s,e}`);
  check('고개 숙인 쪽에 말을 걸면 손님이 나오고 시계가 13분 되돌아감', r.real >= 0 && has(r.a, '종을… 쳐 주세요') && has(r.a, '고개를 들지 않는 쪽은 직원이 아니었다') && !!r.s.en && r.s.clock === r.c1 - 1 && r.e && r.e.gone, JSON.stringify([r.real, r.c1, r.s.clock, r.s.en, r.e]));
  // 이상 현상마다 소리 단서가 먼저 온다(발자국은 끊긴 문 쪽 물소리, 13 문패와 13호 문은 세 칸 안에서 노크, 열세 단은 발소리 하나 더, 빈 복도는 조용)
  r = await ev(`${setup}const out={},cue=(n,a)=>n.filter(c=>c[0]===a).length;
    let w=B.spy('wet');Z(0);B.tk(60*6);out.steps={n:cue(w,.3),pan:w.filter(c=>c[0]===.3).map(c=>Math.sign(c[1]))};w.off();
    let k=B.spy('knock');Z(2);const k0=cue(k,.8);B.run(13,2);const k1=cue(k,.8);B.run(15,2);out.twin={to:G.S.an&&G.S.an.to,k0,k1,k2:cue(k,.8)};k.off();
    k=B.spy('knock');Z(5);const d0=cue(k,.8);B.run(10,2);out.door13={d0,d1:cue(k,.8)};k.off();
    let u=B.spy('upstep');Z(7);const u0=u.length;B.run(20,3);out.stairs={u0,u1:u.length};u.off();
    k=B.spy('knock');w=B.spy('wet');u=B.spy('upstep');Z(3);B.run(20,3);B.run(2,3);out.none={k:cue(k,.8),w:cue(w,.3),u:u.length};k.off();w.off();u.off();
    return out`);
  check('소리 단서: 젖은 발자국은 끊긴 문(14호) 쪽에서 물 밟는 소리가 남', r.steps.n >= 2 && r.steps.pan.every((p) => p > 0), JSON.stringify(r.steps));
  check('소리 단서: 13 문패는 그 문 세 칸 안에 들어설 때 노크가 한 번 남', r.twin.to === 'r14' && r.twin.k0 === 0 && r.twin.k1 === 0 && r.twin.k2 === 1, JSON.stringify(r.twin));
  check('소리 단서: 없던 13호 문도 세 칸 안에서 노크가 한 번 남', r.door13.d0 === 0 && r.door13.d1 === 1, JSON.stringify(r.door13));
  check('소리 단서: 열세 단 계단은 계단 가까이에서 발소리가 하나 더 남', r.stairs.u0 === 0 && r.stairs.u1 === 1, JSON.stringify(r.stairs));
  check('소리 단서: 아무 일 없는 복도에서는 단서 소리가 나지 않음', r.none.k === 0 && r.none.w === 0 && r.none.u === 0, JSON.stringify(r.none));
  /* ----- 새로 더한 이상 현상(끊기지 않는 발자국, 아래층 종 세 번, 한 뼘 열린 13호 문, 가는 시계와 발자국, 그림자 둘) ----- */
  // 근거(코하쿠의 말, 윤슬의 공책)를 받기 전에는 그 카드를 뒤의 쓸 수 있는 카드와 바꿔 미룬다
  r = await ev(`${setup2}const H=['k_p6','k_p7'];
    const b0=Z(1,4,2,null,{heard:H,nb:0});const d0=G.S.deck.slice(0,4);
    const s0=Z(4,7,3,null,{heard:H});const d1=G.S.deck.slice(0,6);
    const c0=Z(3,4,2,null,{heard:H,nb:0});const d2=G.S.deck.slice(0,6);
    const b1=Z(1,4,2,null,{heard:H.concat('k_n2e')});const s1=Z(4,7,3,null,{heard:H.concat('k_d2f')});const c1=Z(3,4,2,null,{heard:H,nb:1});
    return {b0:b0&&b0.t,d0,s0:s0&&s0.t,d1,c0:c0&&c0.t,d2,b1:b1&&b1.t,s1:s1&&s1.t,c1:c1&&c1.t,c1to:c1&&c1.to}`);
  check('아래층 종 세 번: 코하쿠에게 그 말을 듣기 전에는 나오지 않고 뒤로 미뤄짐', r.b0 === 'door13' && r.d0[2] === 'bell3' && r.b1 === 'bell3', JSON.stringify([r.b0, r.d0, r.b1]));
  check('그림자 둘: 둘째 낮 코하쿠의 말을 듣기 전에는 나오지 않고 뒤로 미뤄짐', r.s0 === 'none' && r.d1[5] === 'shadow' && r.s1 === 'shadow', JSON.stringify([r.s0, r.d1, r.s1]));
  check('가는 시계와 발자국: 윤슬의 공책(잉크가 다르다)을 읽기 전에는 나오지 않고 뒤로 미뤄짐', r.c0 === 'none' && r.d2[5] === 'clash' && r.c1 === 'clash' && r.c1to === 'r12', JSON.stringify([r.c0, r.d2, r.c1, r.c1to]));
  // 끊기지 않는 발자국(함정): 규칙 6은 '문 앞에서 끊겨 있으면'. 복도 끝까지 이어지면 아무 일도 없는 것과 같다
  r = await ev(`${setup2}const a=Z(0);const t=B.use(2,3,'left');B.enter('r12');const s=B.st();return {a,t,s,loc:$('loc').textContent}`);
  check('끊기지 않는 발자국(함정): 나타나고, 발자국은 어느 문 앞에서도 끊기지 않고 복도 끝 화분까지 이어짐', r.a && r.a.t === 'stepsby' && has(r.t, '화분 앞까지 와서 멎어 있다'), JSON.stringify([r.a, r.t]));
  check('끊기지 않는 발자국(함정): 겁먹고 되돌아가면 시간만 잃음', r.s.clock === 4 && !r.s.en && r.loc.includes('되돌아왔다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup2}Z(0);B.enter('r14');const s=B.st();return {s,loc:$('loc').textContent}`);
  check('끊기지 않는 발자국(함정): 발자국이 지나간 방에 들어가도 위반이 아니고 시계가 13분 감', r.s.clock === 5 && !r.s.en && r.loc.includes('어느 문 앞에서도 끊기지 않았다'), `clock=${r.s.clock} ${r.loc}`);
  // 아래층 종 세 번: 내려가면 위반(세 번째는 다른 게 대답한다), 다른 방은 +1, 나온 방은 0
  await one('아래층 종 세 번', 1, 'bell3', '종이 세 번 울린 아래층으로 내려가지 않았다', '세 번째는 다른 게 대답한다', `B.enter('lobby')`, `B.enter('bath')`, setup2, ",4,2,null,{heard:['k_n2e']}");
  // 한 뼘 열린 13호 문(셋째 밤, 13호 열쇠를 가진 뒤): 들어가거나 문틈을 들여다보면 위반
  await one('한 뼘 열린 13호 문', 2, 'ajar', '열린 13호 문을 들여다보지 않고 지나쳤다', '한 뼘 열려 있었다', `B.enter('r13')`, `B.enter('bath')`, setup2, ',7,3,null,{key13:1,umb:1}', 7);
  r = await ev(`${setup}const a=Z(5,4,2,null,{key13:1});return {a}`);
  check('한 뼘 열린 13호 문: 둘째 밤에는 13호 열쇠를 받아도 나오지 않음(그 밤 할 일이 13호 문을 여는 것)', r.a && r.a.t === 'none', JSON.stringify(r.a));
  r = await ev(`${setup2}Z(2,7,3,null,{key13:1,umb:1});G.save();B.run(12,2);B.face('up');B.tap('KeyZ');B.settle();const s=B.st();const cp=JSON.parse(G.cp).clock;const a=B.flush();const e=s.en?B.evade():null;return {s,cp,a,e}`);
  check('한 뼘 열린 13호 문: 조사해서 문틈을 들여다봐도 손님이 나오고 시계가 13분 되돌아감', !!r.s.en && r.s.clock === 6 && r.cp === 6 && has(r.a, '문틈으로 안을 들여다보았다') && has(r.a, '들여다보지 말고 지나가야 했다') && r.e && r.e.gone, JSON.stringify([r.s.clock, r.cp, r.a.slice(0, 4), r.e]));
  // 가는 시계와 발자국: 시계 규칙(끼워 넣은 잉크)은 나온 방으로 돌아가라 하고, 발자국은 그 방 앞에서 끊겨 있다. 규칙 6이 이긴다
  r = await ev(`${setup2}const n0=G.notes.length;const a=Z(3,4,2,null,{nb:1});B.tk(10);const tick=G.notes.slice(n0).some(t=>t.includes('째깍'));B.enter('bath');const s=B.st();return {a,tick,s,loc:$('loc').textContent}`);
  check('가는 시계와 발자국: 시계가 가고, 나온 방(12호) 앞에서 발자국이 끊김', r.a && r.a.t === 'clash' && r.a.to === 'r12' && r.a.from === 'r12' && r.tick, JSON.stringify([r.a, r.tick]));
  check('가는 시계와 발자국: 시계 규칙 대신 규칙 6을 따라 다른 방으로 가면 시계가 13분 감', r.s.clock === 5 && !r.s.en && r.loc.includes('발자국이 끊긴 방으로는 돌아가지 않았다'), `clock=${r.s.clock} ${r.loc}`);
  r = await ev(`${setup2}Z(3,4,2,null,{nb:1});B.enter('lobby');const s=B.st();return {s}`);
  check('가는 시계와 발자국: 1층으로 내려가도 규칙 6을 지킨 것이라 시계가 감', r.s.clock === 5 && !r.s.en, `clock=${r.s.clock}`);
  r = await ev(`${setup2}Z(3,4,2,null,{nb:1});G.save();B.enter('r12');const s=B.st();const cp=JSON.parse(G.cp).clock;const a=B.flush();const e=s.en?B.evade():null;return {s,cp,a,e}`);
  check('가는 시계와 발자국: 규칙표의 시계 규칙대로 나온 방에 돌아가면 손님이 나오고 시계가 13분 되돌아감(기록에도)', !!r.s.en && r.s.clock === 3 && r.cp === 3 && has(r.a, '시계 규칙은 잉크가 달랐다') && r.e && r.e.gone, JSON.stringify([r.s.clock, r.cp, r.a.slice(0, 3), r.e]));
  // 그림자 둘(셋째 밤): 열셋 셀 동안 움직이지 않으면 둘째 그림자가 떨어져 나간다. 방향키를 누르면 처음부터
  r = await ev(`${setup2}const n0=G.notes.length;const a=Z(4,7,3,null,{heard:['k_d2f']});B.wait(3);const p1=G.S.an.p;const nt=G.notes.slice(n0),cap=nt.some(t=>t.includes('등 뒤에서 누가 숨을')),cnt=nt.filter(t=>/^(하나|둘|셋|넷|다섯|여섯|일곱|여덟)…$/.test(t)).length;B.keep('left',3);const p2=G.S.an.p;B.wait(5.5);const done=G.S.an.done,loc=$('loc').textContent;B.enter('bath');const s=B.st();return {a,p1:+p1.toFixed(2),p2,cap,cnt,done,loc,s,loc2:$('loc').textContent}`);
  check('그림자 둘: 나타남', r.a && r.a.t === 'shadow', JSON.stringify(r.a));
  check('그림자 둘: 가만히 서 있으면 세어 가다가, 방향키를 누르면 처음부터', r.p1 > 0.4 && r.p1 < 1 && r.p2 === 0, JSON.stringify([r.p1, r.p2]));
  check('그림자 둘: 숨소리에 자막 한 줄, 서 있는 동안 하나… 둘… 하고 센 수가 화면에 뜸(소리를 끈 폰 대비)', r.cap && r.cnt >= 5, JSON.stringify([r.cap, r.cnt]));
  check('그림자 둘: 열셋 셀 동안 움직이지 않으면 둘째 그림자가 떨어져 나가고, 그 뒤 앞으로 가면 시계가 13분 감', r.done === 1 && r.loc.includes('떨어져 나갔다') && r.s.clock === 8 && !r.s.en && r.loc2.includes('그림자가 떨어질 때까지 움직이지 않았다'), JSON.stringify([r.done, r.loc, r.s.clock, r.loc2]));
  r = await ev(`${setup2}Z(4,7,3,null,{heard:['k_d2f']});G.save();B.enter('bath');const s=B.st();const cp=JSON.parse(G.cp).clock;const a=B.flush();const e=s.en?B.evade():null;return {s,cp,a,e}`);
  check('그림자 둘: 그림자가 붙은 채 앞으로 가면 손님이 나오고 시계가 13분 되돌아감(기록에도)', !!r.s.en && r.s.clock === 6 && r.cp === 6 && has(r.a, '떨어지지 않은 그림자') && r.e && r.e.gone, JSON.stringify([r.s.clock, r.cp, r.a.slice(0, 3), r.e]));
  r = await ev(`${setup2}Z(4,7,3,null,{heard:['k_d2f']});B.enter('r12');const s=B.st();return {s,loc:$('loc').textContent}`);
  check('그림자 둘: 나온 방으로 되돌아가면 손님 없이 시계는 그대로', r.s.clock === 7 && !r.s.en && r.loc.includes('되돌아왔다'), `clock=${r.s.clock} ${r.loc}`);
  // 새 종류도 소리가 먼저 온다
  r = await ev(`${setup2}const out={},sp=n=>B.spy(n);
    let p=sp('pass');Z(0);B.tk(60);out.stepsby=p.length;p.off();
    p=sp('farbell');let n0=G.notes.length;Z(1,4,2,null,{heard:['k_n2e']});B.tk(60);out.bell3={n:p.length,note:G.notes.slice(n0).some(t=>t.includes('아래층에서 종소리'))};p.off();
    p=sp('ajar');Z(2,7,3,null,{key13:1});const j0=p.length;B.run(9,2);out.ajar={j0,j1:p.length};p.off();
    p=sp('wet');Z(3,4,2,null,{nb:1});B.tk(60*6);out.clash=p.filter(c=>c[0]===.3).length;p.off();
    p=sp('behind');Z(4,7,3,null,{heard:['k_d2f']});B.tk(60*4);out.shadow=p.length;p.off();
    const q=['pass','farbell','ajar','behind'].map(sp);Z(5);B.run(20,3);B.run(2,3);out.none=q.map(x=>x.length);q.forEach(x=>x.off());
    return out`);
  check('소리 단서: 끊기지 않는 발자국은 젖은 발소리가 복도를 한 번 지나감', r.stepsby === 1, JSON.stringify(r));
  check('소리 단서: 아래층 종 세 번은 들어서자마자 멀리서 종소리(소리를 끈 폰 대비 자막 한 줄)', r.bell3.n === 1 && r.bell3.note, JSON.stringify(r.bell3));
  check('소리 단서: 한 뼘 열린 13호 문은 네 칸 안에 들면 삐걱임이 한 번', r.ajar.j0 === 0 && r.ajar.j1 === 1, JSON.stringify(r.ajar));
  check('소리 단서: 가는 시계와 발자국은 초침에 더해 물 밟는 소리', r.clash >= 2, String(r.clash));
  check('소리 단서: 그림자 둘은 등 뒤에서 숨소리', r.shadow >= 1, String(r.shadow));
  check('소리 단서: 아무 일 없는 복도에서는 새 단서 소리도 나지 않음', r.none.every((n) => n === 0), JSON.stringify(r.none));
  // 폰(390 세로, 한 점이 약 1.2px)에서도 알아챌 만큼 그림이 달라지는지: 같은 자리의 빈 복도와 견줘 바뀐 점이 40개 이상, 빛나게 그리지 않음
  r = await ev(`${setup2}const g=(x,y,w,h)=>{const [cx,cy]=G.cam();return B.grab(x-cx,y-cy,w,h)};const out={};
    Z(2,7,3,null,{key13:1});let A=g(192,16,16,32);Z(5,7,3,null,{key13:1});let N=g(192,16,16,32);out.ajar={d:B.cmp(A,N),br:[B.bright(A),B.bright(N)]};
    Z(1,4,2,null,{heard:['k_n2e']});B.run(19,3);A=g(352,48,16,32);Z(5);B.run(19,3);N=g(352,48,16,32);out.bell3={d:B.cmp(A,N)};
    Z(0);A=g(32,48,80,16);Z(5);N=g(32,48,80,16);out.stepsby={d:B.cmp(A,N),blue:[B.blue(A),B.blue(N)]};
    Z(4,7,3,null,{heard:['k_d2f']});const sx=G.S.x,sy=G.S.y;A=g(sx-26,sy-5,52,8);Z(5,7,3);N=g(sx-26,sy-5,52,8);out.shadow={d:B.cmp(A,N),br:[B.bright(A),B.bright(N)]};
    Z(3,4,2,null,{nb:1});B.run(10,3);const c1=g(160,16,16,16);B.tk(30);const c2=g(160,16,16,16);const pb=B.blue(g(112,32,16,16));Z(5);B.run(10,3);out.clash={run:B.cmp(c1,c2),pb,nb:B.blue(g(112,32,16,16))};
    return out`);
  check('그림: 한 뼘 열린 13호 문은 문틈과 비켜 선 문패와 새는 물이 보임(빛나게 그리지 않음)', r.ajar.d >= 40 && r.ajar.br[0] <= r.ajar.br[1] + 6, JSON.stringify(r.ajar));
  check('그림: 아래층 종 세 번은 계단이 젖고 맨 윗단 너머로 검은 우산 끝이 보임', r.bell3.d >= 40, JSON.stringify(r.bell3));
  check('그림: 끊기지 않는 발자국은 복도 왼쪽 끝까지 이어짐', r.stepsby.d >= 40 && r.stepsby.blue[0] >= 20 && r.stepsby.blue[1] === 0, JSON.stringify(r.stepsby));
  check('그림: 그림자 둘은 발밑에서 좌우로 길게 누운 그림자 두 개(어둡게만)', r.shadow.d >= 40 && r.shadow.br[0] <= r.shadow.br[1] + 2, JSON.stringify(r.shadow));
  check('그림: 가는 시계와 발자국은 시계 바늘이 돌고 나온 방 앞에 발자국이 남음', r.clash.run >= 2 && r.clash.pb >= 6 && r.clash.nb === 0, JSON.stringify(r.clash));
  // 다음 확인들이 앞의 상태를 쓰지 않게 되돌린다(13호실 옷장, 공책, 새로 들은 말)
  await ev(`const P=G.S.P;P.umb=0;P.nb=0;P.heard=(P.heard||[]).filter(k=>k!=='k_n2e'&&k!=='k_d2f');return 1`);
  // 보고 판단하기: 13 문패의 둘째 단서, 손전등 빛에 든 13 문패 소리, 머리와 문패, 도는 시계와 자막, 정전 중 발자국
  r = await ev(`${setup}const door=tx=>{const [cx,cy]=G.cam();return B.grab(tx*16-cx,16-cy,16,16)};
    Z(2,4,2,null,{power:0});B.run(17,3);B.face('up');const tw=door(17);Z(3,4,2,null,{power:0});B.run(17,3);B.face('up');const no=door(17);
    return {cmp:B.cmp(tw,no),red:[B.red(tw),B.red(no)],blue:[B.blue(tw),B.blue(no)],br:[B.bright(tw),B.bright(no)]}`);
  check('문패 13: 숫자 말고도 다름(빨간 숫자, 한 점 처진 오른쪽, 아래로 흐른 젖은 줄)', r.cmp >= 20 && r.red[0] >= 8 && r.red[1] === 0 && r.blue[0] >= 3 && r.blue[1] === 0, JSON.stringify(r));
  check('문패 13: 빛나게 그리지 않음(바탕색 그대로, 평소 문패보다 밝지 않음)', r.br[0] <= r.br[1] + 4, JSON.stringify(r.br));
  r = await ev(`${setup}let p=B.spy('plate');Z(2);const a0=p.length;B.run(12,2);const a1=p.length;B.run(14,2);const a2=p.length;p.off();
    p=B.spy('plate');Z(3);B.run(12,2);const n1=p.length;p.off();
    p=B.spy('plate');Z(5);const d0=p.length;B.face('right');B.tk(2);const d1=p.length;p.off();return {a0,a1,a2,n1,d0,d1}`);
  check('손전등 빛에 13 문패가 들어오면 낮은 소리가 한 번 남(평소 문패는 안 남)', r.a0 === 0 && r.a1 === 1 && r.a2 === 1 && r.n1 === 0 && r.d0 === 0 && r.d1 === 1, JSON.stringify(r));
  r = await ev(`${setup}const plate=()=>{const [cx,cy]=G.cam();return B.red(B.grab(12*16-cx+4,16-cy+2,9,7))};
    Z(5);B.run(12,2);B.face('up');const y0=G.S.y,r0=plate();const lk=B.spy('locked');B.keep('up',40);const y1=G.S.y,r1=plate(),l1=lk.length,loc=$('loc').textContent,mk=!!G.marker,en=!!G.S.en.on;
    B.keep('up',40);const l2=lk.length;B.keep('up',40);const l3=lk.length;lk.off();return {y0:Math.round(y0),y1:Math.round(y1),r0,r1,l1,l2,l3,loc,mk,en,mode:G.mode}`);
  check('문 앞에 바짝 서도 주인공 머리가 문패(13)를 가리지 않음', r.y1 <= 38 && r.r0 >= 8 && r.r1 === r.r0, JSON.stringify(r));
  check('잠긴 문에 부딪히면 짧게 알려 주고(1.6초에 한 번), 13 문이라도 손잡이를 잡은 것이 아님', r.l1 === 1 && r.l2 === 1 && r.l3 === 2 && r.loc === '잠겨 있다' && !r.en && r.mode === 'play', JSON.stringify(r));
  r = await ev(`${setup}const clk=()=>{const [cx,cy]=G.cam();return B.grab(160-cx,16-cy,16,16)};
    Z(1,4,2,null,{power:0});B.run(10,2);B.face('up');const a=clk();B.tk(30);const b=clk();
    Z(3,4,2,null,{power:0});B.run(10,2);B.face('up');const c=clk();B.tk(30);const d=clk();return {run:B.cmp(a,b),still:B.cmp(c,d)}`);
  check('가는 시계는 바늘이 돌고 추가 흔들리는 게 눈에 보임(멈춘 시계는 그대로)', r.run >= 2 && r.still === 0, JSON.stringify(r));
  r = await ev(`${setup}const tk=a=>G.notes.slice(a).filter(t=>t.includes('째깍')).length;let n0=G.notes.length;Z(1);B.tk(3);const c1=tk(n0),on=$('note').classList.contains('on')&&$('note').textContent.includes('째깍');B.tk(180);const c2=tk(n0);
    n0=G.notes.length;Z(3);B.tk(180);const c3=tk(n0);return {c1,on,c2,c3}`);
  check('가는 시계: 첫 째깍 때 자막이 한 번 뜸(소리를 끈 폰 대비), 평소 복도에는 안 뜸', r.c1 === 1 && r.on && r.c2 === 1 && r.c3 === 0, JSON.stringify(r));
  // 째깍 자막이 떠 있는 채 방에 들어갔다가 곧바로 나와도, 자막은 문을 지날 때 지워져 다음 복도(시계가 멎은 문패 13)까지 남지 않는다
  r = await ev(`${setup}Z(1);B.tk(3);const on1=$('note').classList.contains('on')&&$('note').textContent.includes('째깍');B.enter('r12');B.tk(1);const on2=$('note').classList.contains('on');B.exit();B.tk(2);const n=$('note');return {on1,on2,t3:n.classList.contains('on')?n.textContent:'',an:G.S.an&&G.S.an.t}`);
  check('소리 자막(째깍)은 문을 지나 방이 바뀌면 바로 지워져 다음 복도까지 남지 않음', r.on1 && !r.on2 && !r.t3.includes('째깍') && r.an === 'twin', JSON.stringify(r));
  r = await ev(`${setup}const ft=()=>{const [cx,cy]=G.cam();return B.blue(B.grab(288-cx,48-cy,32,16))};Z(0,4,2,null,{power:0});B.tk(2);const s=ft();Z(3,4,2,null,{power:0});B.tk(2);const n=ft();return {s,n,cam:G.cam(),x:G.S.x}`);
  check('정전 중에도 젖은 발자국이 손전등 밖에서 옅게 번들거림', r.s >= 6 && r.n === 0, JSON.stringify(r));
  // 앞 칸 조사 표시와 문
  r = await ev(`${setup}Z(3);B.enter('r12');B.run(1,3);B.face('up');B.tk(1);const desk=G.marker;const px=desk?[...$('cv').getContext('2d').getImageData(desk[0],desk[1]-1,1,1).data]:null;
    B.face('right');B.tk(1);const floor=G.marker;B.run(1,3);B.face('up');B.tap('KeyZ');const msg=G.mode==='msg'&&!G.marker;B.settle();
    B.run(8,3);B.face('up');B.tk(1);const ward=!!G.marker;B.tap('KeyZ');B.settle();const hid=!!G.S.hidden&&!G.marker;if(G.S.hidden)B.tap('KeyZ');B.settle();
    Z(5);B.run(12,2);B.face('up');B.tk(1);const m13=!!G.marker;Z(3);B.run(12,2);B.face('up');B.tk(1);const m12=!!G.marker;
    Z(2);B.run(17,2);B.face('up');B.tk(1);const t17=!!G.marker;Z(3);B.run(17,2);B.face('up');B.tk(1);const n17=!!G.marker;
    return {desk:!!desk,px,floor:!!floor,msg,ward,hid,m13,m12,t17,n17}`);
  check('앞 칸에 조사할 것이 있으면 작은 호박색 표시(대사 중, 숨었을 때는 없음)', r.desk && r.px && r.px[0] > 120 && r.px[0] > r.px[2] * 2 && !r.floor && r.msg && r.ward && r.hid, JSON.stringify(r));
  check('조사 표시는 문패가 13이 되어도 같은 문에서 같게 뜸(이상 현상을 드러내지 않음)', r.m13 === r.m12 && r.m12 && r.t17 === r.n17 && !r.n17, JSON.stringify(r));
  // 대사와 금고 화면에서도 소리가 이어진다
  r = await ev(`${setup}Z(3);B.enter('r12');B.run(3,2);B.face('up');const S=G.S;
    S.en={on:true,m:'r12',x:7*16+8,y:6*16+12,mode:'wander',path:[],rt:0,idle:99,reloc:99,st:0,goal:null,follow:null,wait:99,vt:99,ht:99};
    const beat=B.spy('beat'),wet=B.spy('wet');B.tap('KeyZ');const m=G.mode;B.tk(150);const talk={mode:m,beat:beat.length,wet:wet.length};beat.off();wet.off();B.settle();G.S.en={on:false};return talk`);
  check('손님이 있을 때 대사가 떠 있어도 심장 소리와 물 밟는 소리가 이어짐', r.mode === 'msg' && r.beat >= 2 && r.wet >= 2, JSON.stringify(r));
  r = await ev(`${setup}Z(3);B.go('r14');B.run(6,6);B.face('up');const k=B.spy('knock');B.tap('KeyZ');const m=G.mode;B.tk(60*14);const v=k.map(a=>+(a[0]||1).toFixed(2));k.off();B.tap('KeyX');return {m,n:v.length,v,after:G.mode}`);
  check('금고 화면에서는 문 두드리는 소리가 점점 크게 남(손님은 오지 않음)', r.m === 'pad' && r.n >= 3 && r.v.every((x, i) => !i || x > r.v[i - 1]) && r.after === 'play', JSON.stringify(r));
  // 놀이 화면에서 조사 키를 누르고 있어도 조사가 되풀이되지 않음(대사는 저절로 넘어가 닫히고 다시 열리지 않음)
  r = await ev(`${setup}Z(3);B.enter('r12');B.run(1,3);B.face('up');B.flush();const modes=[];B.kd('KeyZ');for(let i=0;i<150;i++){B.tk(1);modes.push(G.mode)}
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyZ',repeat:true}));B.tk(2);const rep=G.mode;B.ku('KeyZ');B.tk(1);
    let opens=0;modes.forEach((m,i)=>{if(m==='msg'&&(i===0||modes[i-1]!=='msg'))opens++});return {opens,first:modes[0],last:modes[modes.length-1],rep}`);
  check('놀이 화면에서 조사 키를 누르고 있으면 한 번만 조사하고, 대사는 저절로 넘어가 닫힘(되풀이 입력은 무시)', r.first === 'msg' && r.opens === 1 && r.last === 'play' && r.rep === 'play', JSON.stringify(r));
  // 밥을 먹어 마을 말이 들리면 가짜 직원은 '세 번'을 말하고, 쫓는 손님의 말에도 자막이 붙는다
  r = await ev(`${setup}Z(3,4,2,null,{meals:1});G.S.F.tw=0;B.go('lobby');const real=G.S.tw?G.S.tw.real:-1;const a=B.use(3+(1-real),4,'up');const n0=G.notes.length;
    const bars=[];const h=B.hide();let n=0;while(n++<60*40&&G.S.en.on&&G.mode==='play'){B.tk(1);const t=$('hidebar').textContent;if(bars[bars.length-1]!==t)bars.push(t)}B.tap('KeyZ');B.settle();
    return {a,h,notes:G.notes.slice(n0),bars,gone:!G.S.en.on,mode:G.mode}`);
  check('밥을 먹었으면 가짜 직원의 말이 다 들림(종을 세 번 쳐 주세요, 음성 ベルを、さんかい 대로)', has(r.a, '종을 세 번 쳐 주세요') && !has(r.a, '종을… 쳐 주세요'), r.a.slice(0, 3).join(' / '));
  check('밥을 먹었으면 쫓는 손님의 말에 자막이 붙음(숨어 있으면 숨는 줄 끝에, 아니면 아래 짧은 줄에)', r.gone && (r.notes.some((t) => t.startsWith('우산 손님 · "')) || r.bars.some((t) => /"(우산은 챙기셨나요…\?|어디 가셨어요…\?|거기 있죠…\?|13호실로 돌아가셔야죠\.|찾았다\.|같이 가요\.)"/.test(t))), JSON.stringify([r.notes, r.bars.filter((t) => t.includes('"'))]));
  r = await ev(`${setup}Z(0,4,2,null,{meals:0});const n0=G.notes.length;B.enter('r14');B.flush();const bars=[];const h=B.hide();let n=0;while(n++<60*40&&G.S.en.on&&G.mode==='play'){B.tk(1);const t=$('hidebar').textContent;if(bars[bars.length-1]!==t)bars.push(t)}B.tap('KeyZ');B.settle();return {notes:G.notes.slice(n0),bars,gone:!G.S.en.on}`);
  check('밥을 먹지 않았으면 쫓는 손님의 말은 소리뿐(자막 없음)', r.gone && !r.notes.some((t) => t.startsWith('우산 손님')) && !r.bars.some((t) => t.includes('"')), JSON.stringify([r.notes, r.bars]));
  // 숨을 데 없는 13호실(우산을 집기 전)에서 어기면 손님은 문 밖 복도에 선다
  r = await ev(`${setup}const a=Z(0,4,2,null,{key13:1});B.enter('r13');const s=B.st(),em=G.S.en.on&&G.S.en.m;B.exit();const e=B.evade();return {a,s,em,e,after:B.st()}`);
  check('숨을 데 없는 13호실에서 어기면 손님은 문 밖 복도에 서서 기다림(방에 갇히지 않음)', r.a && r.a.to === 'r13' && r.s.m === 'r13' && r.em === 'hall' && r.e && r.e.gone, JSON.stringify([r.a, r.em, r.e]));
  // 숨기: 묻지 않고 바로 숨고, 손님이 옷장 앞에 서면 세기가 멈추고 문틈으로 얼굴이 비치고, 그때 움직이면 잡힌다
  r = await ev(`${setup}Z(3);B.enter('r12');B.flush();B.run(8,3);B.face('up');const S=G.S;
    S.en={on:true,m:'r12',x:2*16+8,y:6*16+12,mode:'wander',path:[],rt:0,idle:0,reloc:99,st:0,goal:null,follow:null,wait:99,vt:99,ht:99};
    B.tap('KeyZ');const now=G.mode==='play'&&!!G.S.hidden&&!G.line.opts,tip=$('hidebar').textContent;
    B.tk(90);const hc1=G.S.hc,bar1=$('hidebar').textContent;
    const e=G.S.en;e.x=8*16+8;e.y=3*16+12;e.path=[];B.tk(120);const hc2=G.S.hc,bar2=$('hidebar').textContent;
    G.tick(0);const face=B.px(206,84,18,18).max;
    e.x=2*16+8;e.y=6*16+12;B.tk(60);const hc3=G.S.hc,bar3=$('hidebar').textContent;G.tick(0);const face2=B.px(206,84,18,18).max;
    const cr=B.spy('creak');B.tap('ArrowLeft');const far={mode:G.mode,em:G.S.en.mode,creak:cr.length,hidden:!!G.S.hidden};cr.off();
    B.tk(40);Object.assign(G.S.en,{mode:'wander',path:[],wait:99,x:8*16+8-40,y:3*16+12});
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft',repeat:true}));window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowLeft'}));B.tk(1);const held=G.mode;
    B.tap('ArrowLeft');const near=G.mode;
    return {now,tip,hc1:+hc1.toFixed(2),bar1,hc2:+hc2.toFixed(2),bar2,face,face2,hc3:+hc3.toFixed(2),bar3,far,held,near}`);
  check('손님이 있을 때는 옷장 앞에서 묻지 않고 바로 숨고, 움직이면 삐걱인다고 알려 줌', r.now && r.tip.includes('움직이면 옷장이 삐걱인다'), JSON.stringify(r));
  check('손님이 옷장 바로 앞에 서 있는 동안은 세기가 멈춤', r.hc1 > 1 && r.hc2 === r.hc1 && r.bar2.includes('문 바로 앞에 서 있다'), JSON.stringify([r.hc1, r.hc2, r.bar1, r.bar2]));
  check('손님이 물러나면 세던 수에서 이어 셈', r.hc3 > r.hc2 && /하나|둘|셋/.test(r.bar3), JSON.stringify([r.hc3, r.bar3]));
  check('옷장 앞에 선 손님의 얼굴이 문틈으로 비침', r.face > 130 && r.face > r.face2, `얼굴 밝기 ${r.face}, 물러난 뒤 ${r.face2}`);
  check('숨은 채 움직이면 삐걱 소리가 나고, 손님이 멀면 들키지는 않고 다가옴', r.far.mode === 'play' && r.far.hidden && r.far.creak === 1 && r.far.em === 'search', JSON.stringify(r.far));
  check('걷던 키를 누른 채 들어간 것(키 되풀이)은 삐걱으로 치지 않음', r.held === 'play', r.held);
  check('손님이 코앞(48px 안)일 때 방향키를 새로 누르면 삐걱 소리 뒤 잡힘', r.near === 'freeze', r.near);
  await sleep(1700);
  r = await ev(`const m0=G.mode;B.outro();const o=G.outlog.slice(-1)[0],end=B.end(),mode=G.mode;$('retry').click();B.settle();return {m0,o,end,mode,after:G.mode}`);
  check('삐걱여서 잡히면 체크아웃 장면을 지나 체크아웃 화면으로 감', r.m0 === 'outro' && r.o.k === 'bad' && r.mode === 'end' && r.end.k === 'bad' && r.after === 'play', JSON.stringify(r));
  r = await ev(`${setup}Z(3,9,3);G.S.F={vh:1,vl:1,tw:1,k11:1,fin:1,dawn:1,vf:1,last:1};B.go('lobby');B.flush();B.run(7,6);B.face('down');B.tap('KeyZ');const ok=B.until('나갈까');const sel0=G.line.sel;B.tk(30);const bl=B.spy('blip');B.tap('KeyZ');const z=G.mode==='msg'&&!!G.line.opts,hz=$('choices').dataset.hint||'',nz=$('choices').classList.contains('nudge'),bz=bl.length;bl.off();B.tap('KeyX');const x=G.mode==='msg'&&!!G.line.opts;B.tap('ArrowRight');const sel1=G.line.sel;B.tap('ArrowRight');B.tap('KeyZ');return {ok,sel0,z,x,hz,nz,bz,sel1,mode:G.mode,end:G.S.end||'',gone:$('choices').dataset.hint===undefined&&!$('choices').classList.contains('nudge'),co:matchMedia('(pointer:coarse)').matches}`);
  check('되돌릴 수 없는 선택(정문)은 커서 없이 뜨고, 조사 키와 X 로는 골라지지 않음', r.ok && r.sel0 === -1 && r.z && r.x, JSON.stringify(r));
  check('커서 없는 선택지에서 조사 키를 누르면 고르지 않고 짧은 소리와 깜빡임, 고르는 법 한 줄(방향키로 고른 뒤 조사 키)이 붙고, 고른 뒤 사라짐', r.bz >= 1 && r.nz && r.hz.includes(r.co ? '고를 단추' : '방향키로 고른') && r.gone, JSON.stringify(r));
  check('방향키를 누르면 커서가 생기고, 아직을 고르면 나가지 않음', r.sel1 === 0 && r.mode === 'play' && !r.end, JSON.stringify(r));
  r = await ev(`const R=Math.random;const mk=seed=>{let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}};
    const run=seed=>{Math.random=mk(seed);return [1,2,3].map(n=>G.newDeck(n))};const a=run(13),b=run(13),c=run(99);Math.random=R;
    const adj=d=>d.some((t,i)=>i&&t===d[i-1]);const same=(d,n)=>[...d].sort().join()===[...G.seq[n]].sort().join();
    return {same13:JSON.stringify(a)===JSON.stringify(b),diff:JSON.stringify(a)!==JSON.stringify(c),adj:a.concat(c).some(adj),pool:a.every((d,i)=>same(d,i+1)),first:a[0][0]==='twin'&&c[0][0]==='twin',moved:a.some((d,i)=>d.join()!==G.seq[i+1].join())}`);
  check('같은 씨앗이면 밤마다 섞인 순서가 같고, 씨앗이 다르면 달라짐', r.same13 && r.diff, JSON.stringify(r));
  check('섞어도 밤마다 같은 묶음을 쓰고, 같은 종류가 연달아 나오지 않으며, 첫째 밤 첫 판정은 문패 13', r.pool && !r.adj && r.first && r.moved, JSON.stringify(r));
  r = await ev(`${setup}Z(3);const S=G.S;S.night=3;S.clock=9;S.F={vh:1,vl:1,tw:1,k11:1,dawn:1,vf:1,last:1,fin:1,bellN:1};S.P.torn=1;B.go('lobby');B.flush();G.save();const d0=G.deaths;[0,1,2].forEach(()=>B.use(5,4,'up'));return {mode:G.mode,d0}`);
  await sleep(1700);
  const d0 = r.d0;
  r = await ev(`const m0=G.mode;B.outro();return {m0,o:G.outlog.slice(-1)[0],end:B.end(),mode:G.mode}`);
  check('셋째 밤에 종을 세 번 치면 바로 잡힘(체크아웃 장면을 지나 카드로)', r.m0 === 'outro' && r.o.k === 'bad' && r.mode === 'end' && r.end.k === 'bad', JSON.stringify(r));
  r = await ev(`$('retry').click();B.settle();const a=B.flush(),s=JSON.parse(JSON.stringify(B.st()));const p=B.push(9);B.wait(1.6);const b=B.flush();return {a,s,p,b,deaths:G.deaths}`);
  check('셋째 밤 05:10에서 잡혀 다시 하면 04:57로 돌아가고, 05:10 연출이 다시 나옴', r.s.clock === 8 && !r.s.F.dawn && !r.s.F.vf && has(r.a, '잡히기 전보다 13분 이르다') && r.deaths === d0 + 1 && r.p.clock === 9 && has(r.b, '첫 버스야'), JSON.stringify([r.s.clock, r.s.F, r.p, r.deaths, d0]));
  check('다시 하면 5시 10분 뒤의 일(숙박부, 울린 종, 마지막 추격)도 처음부터', !r.s.F.fin && !r.s.F.bellN && !r.s.F.last && r.s.P.torn === 1, JSON.stringify([r.s.F, r.s.P.torn]));
  r = await ev(`const f=B.finale();const w=B.go('lobby');B.flush();B.use(4,4,'up');const fin=G.S.F.fin;B.wait(13);const a=B.flush(),b1=G.S.F.bellN;B.wait(13);const b2=G.S.F.bellN;return {f:{trig:f.trig,gone:!!(f.e&&f.e.gone),seen:f.seen},w,fin,a,b1,b2}`);
  check('다시 한 뒤에도 마지막 추격이 나오고, 종 타이머가 다시 걸림(찢은 숙박부는 그대로라 둘째 종까지 이어짐)', r.f.trig !== 'none' && r.f.gone && r.w === 'ok' && r.fin === 1 && r.b1 === 1 && r.b2 === 2 && has(r.a, '(아무도 치지 않았는데.)'), JSON.stringify(r));
  // 셋째 밤 05:10 이 된 바로 그 순간(새벽 대사 전)의 저장에서 이어 해도, 새벽 대사가 나오고 다음 복도에서 마지막 추격이 나온다
  r = await ev(`${setup}Z(3,8,3,{},{key13:1});B.enter('bath');const cp=JSON.parse(G.cp),sv=B.saved();$('again').click();const ct=$('cont').textContent;$('cont').click();B.settle();B.wait(2);const a=B.flush(),dq=G.S.F.dq||0,m=G.S.m;B.exit();const en=!!G.S.en.on,last=G.S.F.last||0,b=B.flush();const e=en?B.evade():null;return {cp:{clock:cp.clock,dq:cp.F.dq,dawn:cp.F.dawn},sv:!!sv,ct,a,dq,m,en,last,b,e}`);
  check('셋째 밤 05:10 저장(새벽 대사 전)에서 이어서 하면 새벽 대사가 다시 나옴', r.cp.clock === 9 && r.cp.dq === 1 && r.sv && r.ct.includes('셋째 밤 05:10') && has(r.a, '첫 버스야') && r.dq === 0 && r.m === 'bath', JSON.stringify([r.cp, r.ct, r.a, r.dq]));
  check('그렇게 이어 한 판에서도 복도에 나서면 마지막 추격이 나오고, 숨어서 넘김', r.en && r.last === 1 && has(r.b, '13호실로 돌아가셔야죠') && r.e && r.e.gone, JSON.stringify([r.en, r.last, r.b, r.e]));
  // 쫓기는 동안 숨지 않고 같은 방(복도)에 서 있으면, 멀리서 나타난 손님도 찾다 마는 일 없이 다가와 잡는다(놓치는 것은 숨었을 때와 방을 옮겼을 때뿐)
  r = await ev(`${setup}B.want={'목소리가 대답을':'대답한다'};Z(4);B.want={};const on=!!G.S.en.on;const modes=[];let n=0,d0=0;while(n++<60*12&&G.mode==='play'){B.tk(1);const e=G.S.en;if(e.on&&!e.follow&&e.m===G.S.m){if(!d0)d0=Math.round(Math.hypot(e.x-G.S.x,e.y-G.S.y));if(modes[modes.length-1]!==e.mode)modes.push(e.mode)}}return {on,d0,modes,t:+(n/60).toFixed(1),m:G.mode}`);
  check('쫓기는 동안 숨지 않고 복도에 서 있으면 멀리(11칸 밖)서 나타난 손님도 놓치지 않고 다가와 잡음', r.on && r.d0 > 11 * 16 && r.modes.join() === 'chase' && r.m === 'freeze' && r.t < 10, JSON.stringify(r));
  await sleep(1700);
  r = await ev(`B.outro();const end=G.mode;$('retry').click();B.settle();return {end,after:G.mode}`);
  check('그렇게 잡히면 체크아웃 카드로 가고, 다시 하면 놀이 화면', r.end === 'end' && r.after === 'play', JSON.stringify(r));
  // 둘째 밤 끝: 할당량과 13호실을 마치면 바로 잘 수 없고, 1층의 우비들을 본 뒤에 잔다. 우비들은 1층을 떠나면 사라진다.
  r = await ev(`${setup}Z(3,6,2,{r13:1},{key13:1});B.enter('r12');B.flush();const gate=B.bed(),goal=G.goal(),gr=G.goalRoom();const w=B.go('lobby');const a=B.flush(),n=G.npcs().map(x=>x.id);const [cx,cy]=G.cam();const g1=B.grab(7*16-cx,5*16-cy-8,16,24);const t=B.use(7,4,'down');const ex=B.exit();const n1=G.npcs().length;const w2=B.go('lobby');const b=B.flush(),n2=G.npcs().map(x=>x.id);const g2=B.grab(7*16-cx,5*16-cy-8,16,24);B.want={'이불에 누울까':'아직'};B.go('r12');const bed=B.bed();B.want={};return {gate,goal,gr,w,a,n,t,ex,n1,w2,b,n2,px:B.cmp(g1,g2),bed,rc:G.S.F.rc,day:G.S.day}`);
  check('둘째 밤 할당량과 13호실 뒤 누우려 하면 아래층 발소리 때문에 잠이 오지 않고, 할 일과 노리는 방이 1층', has(r.gate, '내려가 봐야겠어') && !r.gate.some((l) => l.includes('누울까')) && r.goal.includes('1층에서 발소리가 여럿 난다') && r.gr === 'lobby', JSON.stringify([r.gate, r.goal, r.gr]));
  check('1층에는 우비 입은 마을 사람 여섯과 여주인이 서 있고(그려짐), 말을 걸어도 대답이 없음', r.w === 'ok' && r.n.filter((x) => x === 'rc').length === 6 && r.n.includes('tome') && !r.n.includes('kohaku') && r.px >= 40 && has(r.t, '아무 대답도 없다'), JSON.stringify([r.w, r.n, r.px, r.t]));
  check('우비들 사이로 계단까지 막히지 않고, 1층을 떠났다 오면 사라지고 젖은 발자국만 남음', r.ex === 'hall' && r.n1 === 0 && r.w2 === 'ok' && r.n2.join() === 'kohaku' && has(r.b, '젖은 발자국만 빽빽하게') && r.rc === 2, JSON.stringify([r.ex, r.w2, r.n2, r.b]));
  check('우비들을 본 뒤에는 누울 수 있음', r.bed.some((l) => l.includes('이불에 누울까')) && r.day === 0, r.bed.join(' / '));
  // 목소리를 꺼 두면 낮 복도의 겹친 물음은 소리 없이 자막 한 줄만 뜬다
  r = await ev(`${setup}Z(3);const S=G.S;S.an=null;S.day=1;S.F={tome:1,cop:1,vh:1,vl:1};B.go('lobby');B.flush();$('voice').click();const v0=G.vlog.length,n0=G.notes.length;B.exit();const vl=G.vlog.slice(v0),nt=G.notes.slice(n0),ch=G.S.F.chorus;$('voice').click();return {vl,nt,ch,vo:$('voice').textContent}`);
  check('목소리를 꺼 두면 낮 복도의 겹친 물음은 소리 없이 자막 한 줄만', r.vl.length === 0 && r.ch === 1 && r.nt.some((t) => t.includes('겹친 목소리')) && r.vo === '목소리 끄기', JSON.stringify(r));
  // 윤슬의 흔적은 차례대로: 공책을 읽기 전 11호실 거울은 첫 밤과 같은 놀람, 뜯긴 장을 찾기 전 화장실 거울에는 그림이 없다
  r = await ev(`${setup}Z(3,4,2,null,{nb:0,pg:0,mi:0});const w=B.go('r11');const a=B.use(6,2,'up');const w2=B.go('bath');const b=B.use(2,1,'up');return {w,a,w2,b,pg:G.S.P.pg||0}`);
  check('공책을 읽기 전 11호실 거울은 뜯긴 장 없이 첫 밤과 같은 놀람', r.w === 'ok' && !has(r.a, '접힌 종이') && has(r.a, '뒤돌아보지 마') && !r.pg, JSON.stringify([r.w, r.a]));
  check('뜯긴 장을 찾기 전 화장실 거울에는 "대답해 줘"만 있고 그림은 없음', r.w2 === 'ok' && has(r.b, '"대답해 줘"') && !has(r.b, '작은 사람이 둘'), JSON.stringify([r.w2, r.b]));
  check('공책을 읽기 전에는 화장실 거울이 11호실을 가리키지 않음', !has(r.b, '11호실'), JSON.stringify(r.b));
  // 공책(거울 뒤)을 읽고 뜯긴 장은 아직이면, 화장실 거울은 붙박이라 틀 달린 11호실 거울을 떠올린다(헤매지 않게). 둘째 낮에도 같다.
  r = await ev(`${setup}Z(3,4,2,null,{nb:1,pg:0,mi:0});const w=B.go('bath');const b=B.use(2,1,'up');return {w,b}`);
  check('공책을 읽고 뜯긴 장을 아직 못 찾았으면 화장실 거울이 "여기가 아니야, 11호실"이라고 가리킴', r.w === 'ok' && has(r.b, '"대답해 줘"') && has(r.b, '틀 달린 거울은 11호실이야'), JSON.stringify(r));
  // 끝 화면으로 가므로 표의 맨 뒤에 둔다
  // 셋째 밤 마무리의 종: 숙박부를 받으면 12초 뒤 한 번, 찢으면 두 번, 그 뒤 45초 머물면 세 번 울리고 정문과 같은 갈래로 끝난다
  r = await ev(`${setup}Z(3);const S=G.S;S.night=3;S.clock=9;S.F={vh:1,vl:1,tw:1,k11:1,dawn:1,vf:1,last:1};Object.assign(S.P,{ans:1,gave:0,torn:0,umb:1});B.go('lobby');B.flush();
    B.use(4,4,'up');const fin=G.S.F.fin;B.wait(6);const b0=G.S.F.bellN||0;B.wait(7);const a1=B.flush(),b1=G.S.F.bellN,t1=$('loc').textContent;
    B.want={'숙박부 열세 번째 줄':'찢는다'};const l=B.use(3,4,'up');B.want={};const b2=G.S.F.bellN,t2=$('loc').textContent,cp2=JSON.parse(G.cp).F.bellN;
    B.wait(40);const b2b=G.S.F.bellN,m2=G.mode,d0=G.deaths;B.wait(10);const a3=B.flush();
    return {fin,b0,a1,b1,t1,l,b2,t2,cp2,b2b,m2,a3,end:B.end(),mode:G.mode,dd:G.deaths-d0}`);
  check('셋째 밤 종: 숙박부를 받고 12초 뒤 종이 혼자 한 번 울리고, 윤슬의 말을 떠올림', r.fin === 1 && r.b0 === 0 && r.b1 === 1 && has(r.a1, '(종이 울리기 전에, 라고 했어.)') && r.t1.includes('혼자 울렸다'), JSON.stringify([r.fin, r.b0, r.b1, r.t1, r.a1]));
  check('셋째 밤 종: 숙박부를 찢으면 두 번째 종이 울리고 기록에도 남음', r.b2 === 2 && r.t2.includes('두 번') && r.cp2 === 2 && has(r.l, '세 번째가 울리기 전에'), JSON.stringify([r.b2, r.t2, r.cp2]));
  check('셋째 밤 종: 그 뒤 오래 머물면 세 번째 종이 울리고 정문과 같은 갈래로 끝남(잡히지 않음)', r.b2b === 2 && r.m2 === 'play' && has(r.a3, '세 번째로 울렸다') && r.mode === 'end' && r.end.k === 'bus' && r.end.retry && r.dd === 0, JSON.stringify([r.b2b, r.m2, r.end, r.dd]));
  await outroCheck('bus', '세 번째 종');
  // 엔딩 앞 장면 넘기기: 처음 0.4초 동안 누른 키, 누른 채로 있는 키로는 넘어가지 않고, 새로 누르거나 무대를 탭하면 넘어간다.
  // 비 그침을 종이 울리기 전에 넘기면 카드에서 종 세 번과 목소리를 낸다(장면에서 이미 울렸으면 목소리만).
  r = await ev(`$('retry').click();B.settle();const back=G.mode,S=G.S;Object.assign(S.P,{ans:1,gave:1,torn:1});const n0=G.outlog.length;
    G.ending('rain');const cine=$('stage').classList.contains('cine'),hid=getComputedStyle($('clock')).visibility==='hidden'&&getComputedStyle($('loc')).visibility==='hidden';B.tk(6);B.tap('KeyZ');const early=G.mode;B.kd('KeyZ');B.tk(40);const held=G.mode;B.ku('KeyZ');B.tk(1);B.tap('KeyZ');
    const after=G.mode,o1=G.outlog[n0],endt=G.endt,beats=o1&&o1.beats.slice();$('retry').click();B.settle();const back2=G.mode;
    G.ending('bus');B.tk(30);B.touch($('cv'));const tap=G.mode,o2=G.outlog[n0+1];$('retry').click();B.settle();return {back,cine,hid,early,held,after,o1,endt,beats,back2,tap,o2,after2:G.mode}`);
  check('엔딩 앞 장면에서는 방 이름과 시계가 감춰짐', r.back === 'play' && r.cine && r.hid, JSON.stringify(r));
  check('엔딩 앞 장면은 처음 0.4초 동안 누른 키와, 누른 채로 둔 키로는 넘어가지 않음', r.early === 'outro' && r.held === 'outro', JSON.stringify(r));
  check('엔딩 앞 장면은 조사 키를 새로 누르면 넘어가 카드로 감(넘긴 것으로 기록)', r.after === 'end' && r.o1 && r.o1.k === 'rain' && r.o1.skip === true && r.o1.t < 1.2, JSON.stringify(r.o1));
  check('비 그침 장면을 종 전에 넘기면 카드에서 종 세 번과 목소리를 냄', !r.beats.includes('bell1') && r.endt === 4, JSON.stringify([r.beats, r.endt]));
  check('엔딩 앞 장면은 무대를 탭해도 넘어감', r.back2 === 'play' && r.tap === 'end' && r.o2 && r.o2.k === 'bus' && r.o2.skip === true && r.after2 === 'play', JSON.stringify([r.back2, r.tap, r.o2, r.after2]));
  // 엔딩 카드마다 다른 점 글자 표식. 빨강은 13에만, 호박색은 카드마다 하나(본 엔딩 기록 속 방금 본 엔딩 이름).
  r = await ev(`const out={},AC='rgb(242, 178, 51)',RD='rgb(208, 57, 47)';for(const k of ['bad','regular','bus','umbrella','rain']){G.showEnd(k);const el=$('endClock'),g=[...el.querySelectorAll('g.r')];
    const amber=[...$('end').querySelectorAll('*')].filter(e=>e.offsetParent&&!e.children.length&&e.textContent.trim()&&getComputedStyle(e).color===AC).map(e=>e.textContent);
    out[k]={label:el.getAttribute('aria-label'),svg:el.innerHTML.length,dots:[...el.querySelectorAll('circle:not([opacity])')].length,red:g.length,redOk:g.every(x=>getComputedStyle(x).fill===RD),clr:getComputedStyle(el).color,amber,h:$('endH').textContent,shown:!$('end').hidden}}
    out.deaths=G.deaths;return out`);
  { const ks = ['bad', 'regular', 'bus', 'umbrella', 'rain'];
    const sig = ks.map((k) => r[k].label + '|' + r[k].clr);
    check('엔딩 카드 다섯 장의 점 글자 표식이 서로 다름(글자나 색)', new Set(sig).size === 5 && ks.every((k) => r[k].shown && r[k].dots > 20), sig.join(' / '));
    check('체크아웃 카드의 표식은 그림 아래 날짜 수(12 + 잡힌 횟수)', r.bad.label === `그림 아래 날짜 ${12 + r.deaths}개`, JSON.stringify([r.bad.label, r.deaths]));
    check('엔딩 카드의 점 글자는 13일 때만 빨강', ks.every((k) => r[k].red === (/13/.test(r[k].label) ? 2 : 0) && r[k].redOk), JSON.stringify(ks.map((k) => [k, r[k].label, r[k].red])));
    check('엔딩 카드의 호박색은 하나뿐이고, 본 엔딩 기록 속 그 엔딩 이름', ks.every((k) => r[k].amber.length === 1 && r[k].amber[0] === r[k].h), JSON.stringify(ks.map((k) => r[k].amber))); }
  const res = await finish();
  // --shots 일 때만: 표를 다 돈 뒤에 갈래 길에서는 잘 안 찍히는 새 장면(옷장 틈의 얼굴, 셋째 밤 마지막 추격)을 더 찍는다.
  // 위의 확인 항목과 대사 줄 수가 다 센 뒤라 숫자는 바뀌지 않는다. 찍기 전에 그 장면이 맞는지만 확인한다.
  if (WANT_SHOTS) {
    shooting = true;
    r = await ev(`if(G.mode==='end'&&!$('retry').hidden){$('retry').click();B.settle()}return G.mode`);
    check('화면 모음: 엔딩 카드에서 다시 하면 놀이 화면', r === 'play', r);
    if (r === 'play') {
      r = await ev(`${setup}Z(3);B.enter('r12');B.flush();B.run(8,3);B.face('up');const S=G.S;
        S.en={on:true,m:'r12',x:2*16+8,y:6*16+12,mode:'wander',path:[],rt:0,idle:0,reloc:99,st:0,goal:null,follow:null,wait:99,vt:99,ht:99};
        B.tap('KeyZ');B.tk(90);const e=G.S.en;e.x=8*16+8;e.y=3*16+12;e.path=[];B.tk(120);return {hidden:!!G.S.hidden,mode:G.mode,bar:$('hidebar').textContent}`);
      check('화면 모음: 옷장 틈의 얼굴은 숨은 채 손님이 옷장 바로 앞에 선 때', r.hidden && r.mode === 'play' && r.bar.includes('문 바로 앞'), JSON.stringify(r));
      await shot('18-hide-face');
      // 셋째 밤 04:57 에서 화장실에 들어가 시계가 05:10 이 되고(새벽 대사), 다시 복도에 나서면 계단 쪽에서 손님이 올라온다
      r = await ev(`${setup}Z(3,8,3);B.enter('bath');B.wait(2);B.settle();B.flush();B.exit();const on=!!G.S.en.on,a=B.flush();B.tk(40);
        return {on,a,m:G.S.m,last:G.S.F.last||0,mode:G.mode,d:Math.round(B.ed()),p:[2,7,12,17].map(G.plate),clock:$('clock').getAttribute('aria-label')}`);
      check('화면 모음: 셋째 밤 05:10 뒤 복도에 나서면 마지막 추격, 문패는 전부 13이고 시계는 05:10, 손님은 아직 떨어져 있음', r.on && r.m === 'hall' && r.last === 1 && r.mode === 'play' && r.d > 24 && r.d < 999 && r.p.join() === '13,13,13,13' && r.clock.endsWith('05:10'), JSON.stringify(r));
      await shot('19-finale');
    }
    shooting = false;
  }
  return res;
}

// 좁은 아이폰(SE, mini)과 툴바가 보이는 아이폰 SE 사파리. 머리줄이 한 줄이고 ▼ 까지 조작판이 한 화면에 들어오는지,
// 다섯 엔딩 카드가 가장 긴 문장 조합(아침 버스 여섯 줄, 기록, 귀띔)으로도 무대 안에 다 들어가고 무대가 스크롤되지 않는지 본다.
async function narrow(label, metrics) {
  view = label;
  await C.send('Page.navigate', { url: 'about:blank' });
  await sleep(400);
  await C.send('Storage.clearDataForOrigin', { origin: C.base.replace(/\/$/, ''), storageTypes: 'local_storage' });
  await C.go('index.html', metrics);
  await C.ev('const G=window.__13,$=id=>document.getElementById(id);' + BOT);
  let r = await ev(`const hd=document.querySelector('header').getBoundingClientRect(),c=document.querySelector('.ctl').getBoundingClientRect();return {hh:Math.round(hd.height),ctlB:Math.round(c.bottom),ih:innerHeight,sw:document.documentElement.scrollWidth,iw:innerWidth,title:B.inside('title'),coarse:matchMedia('(pointer:coarse)').matches}`);
  check('머리줄이 한 줄이고 가로로 넘치지 않음', r.coarse && r.hh <= 48 && r.sw <= r.iw, JSON.stringify(r));
  check('십자키 ▼ 까지 조작판이 한 화면 안에 들어옴', r.ctlB <= r.ih, `${r.ctlB}/${r.ih}`);
  check('제목 화면이 무대 안에 다 들어감', r.title, JSON.stringify(r));
  // b3 이면 실제 판처럼 단추 셋(○○부터 다시, 둘째 밤부터, 처음부터)을 띄우고 다시 맞춘다(G.fitEnd)
  r = await ev(`$('go').click();const S=G.S,out={};const one=(key,k,P,b3)=>{Object.assign(S.P,P||{});G.showEnd(k);if(b3){$('retry').hidden=false;$('retry').textContent='셋째 밤 05:10부터 다시';$('ch2').hidden=false;G.fitEnd()}out[key]=[B.inside('end'),$('stage').scrollTop,$('end').scrollTop,$('endHint').hidden?0:1]};
    one('bus0','bus',{ans:0,torn:0,sign:1});one('bus0b3','bus',{ans:0,torn:0,sign:1},1);one('busN','bus',{ans:0,torn:0,sign:0});one('bus1','bus',{ans:1,torn:1,gave:0});one('umbb3','umbrella',null,1);for(const k of ['bad','regular','umbrella','rain'])one(k,k);
    $('again').click();out.title=[B.inside('title'),$('stage').scrollTop];return out`);
  const ks = ['bus0', 'bus0b3', 'busN', 'bus1', 'umbb3', 'bad', 'regular', 'umbrella', 'rain'];
  check('다섯 엔딩 카드가 가장 긴 문장(아침 버스 여섯 줄, 기록, 귀띔, 단추 셋)으로도 무대 안에 다 들어감', ks.every((k) => r[k][0]), JSON.stringify(r));
  check(metrics.width >= 375 ? '375 폭에서는 아침 버스 여섯 줄 카드에도 못 본 엔딩 귀띔이 남음' : '360 폭에서는 넘칠 때만 귀띔을 숨기고, 넘치지 않는 카드에는 귀띔이 남음', metrics.width >= 375 ? r.bus0[3] === 1 && r.bus0b3[3] === 1 : r.bad[3] === 1 && r.umbrella[3] === 1, JSON.stringify(r));
  check('엔딩 카드와 처음부터 단추에 초점이 가도 무대가 스크롤되지 않음', ks.every((k) => r[k][1] === 0 && r[k][2] === 0) && r.title[0] && r.title[1] === 0, JSON.stringify(r));
}
// 도입 두 길과 이어서 하기. 짧은 길(버스에서 내린다)은 종까지 대사 다섯 줄, 거기서 뺀 내용은 종 뒤에 나온다.
async function intro(label, metrics) {
  view = label;
  const boot = async (clear) => {
    await C.send('Page.navigate', { url: 'about:blank' });
    await sleep(400);
    if (clear) await C.send('Storage.clearDataForOrigin', { origin: C.base.replace(/\/$/, ''), storageTypes: 'local_storage' });
    await C.go('index.html', metrics);
    await C.ev('const G=window.__13,$=id=>document.getElementById(id);' + BOT);
  };
  // 시작 단추를 누르고 첫 선택까지, 그리고 첫째 밤까지 읽는다. pick 은 첫 선택의 답.
  const play = (btn, pick = '친다') => ev(`$('nm').value='서리';$('nk').value='리야';B.want={'종을 쳐 볼까':'${pick}'};$('${btn}').click();
    const ok=B.until('종을 쳐 볼까');const before=B.flush(),s1=G.stats;B.settle();const after=B.flush(),st=B.st();
    return {ok,before,after,s1,s2:G.stats,st,keys:Object.keys(G.S).sort().join(),heard:G.S.P.heard,over:B.over}`);
  const night1 = (r) => r.st.mode === 'play' && r.st.m === 'r12' && r.st.night === 1;

  await boot(true);
  let r = await ev(`return {s:G.stats,fit:B.inside('title'),h:$('goFull').getBoundingClientRect().height,t:$('goFull').textContent}`);
  check('화면을 열면 방문만 셈', r.s.join() === 'visit', r.s.join());
  check('제목 화면에 긴 도입 단추가 있고 무대 안에 다 들어감', r.fit && r.h >= 40 && r.t === '도입 전체 읽고 시작', JSON.stringify(r));
  const short = await play('go');
  check('짧은 길: 종을 칠지 묻기 전 대사가 다섯 줄', short.ok && short.before.length === 5, JSON.stringify(short.before));
  check('짧은 길: 종 앞에 동생 윤슬, 노란 우산, 13 문, 작년, 묵은 적 없다, 12호실까지가 다 나옴',
    ['윤슬', '노란 우산', '13이라 적힌 문', '작년', '묵은 적 없어요', '12호실까지'].every((t) => has(short.before, t)), JSON.stringify(short.before));
  check('짧은 길: 뺀 내용(우산 없이 걷기, 버스 두 번, 빈 방, 숙박부, 이름, 알아듣지 못한 뒷말, 안녕히 주무세요, 코하쿠)이 종 뒤에 나옴',
    ['우산 없이 걸었다', '하루에 두 번', '빈 방 있어요', '12호실이요', '숙박부에 적을게요', '] 서리.', '적었어요', '알아듣지 못했다', '안녕히 주무세요', '코하쿠'].every((t) => has(short.after, t)), JSON.stringify(short.after));
  check('짧은 길: 종 두 번과 세 번째 말리기 뒤에 첫째 밤 12호실', night1(short) && has(short.after, '종 위에 손을 얹었다') && short.heard.includes('k_p6') && short.heard.includes('k_p7'), JSON.stringify([short.st.m, short.heard]));
  check('짧은 길: 시작, 첫 선택, 첫째 밤 도착을 따로 셈', short.s1.join() === 'visit,start_short' && short.s2.join() === 'visit,start_short,first_choice,night1', JSON.stringify([short.s1, short.s2]));
  check('짧은 길 대사가 상자 안에 다 들어감', short.over.length === 0, short.over.join(' / '));

  // 새로고침 뒤 이어서: 도입을 다시 읽지 않고 첫째 밤으로
  await boot(false);
  r = await ev(`const c=!$('contRow').hidden,fit=B.inside('title');$('cont').click();const first=G.line.text;B.settle();return {c,fit,first,st:B.st(),s:G.stats}`);
  check('짧은 길로 시작한 판을 이어서 하면 첫째 밤 12호실', r.c && night1({ st: r.st }) && r.first.includes('빗소리가 다시 들린다'), JSON.stringify([r.c, r.first, r.st.m]));
  check('이어서 하기는 새 시작으로 세지 않음', r.s.join() === 'visit', r.s.join());
  check('저장이 있는 제목 화면도 무대 안에 다 들어감', r.fit);
  await boot(false);
  r = await ev(`const a=$('goFull'),b=$('go');a.click();const one=[a.textContent,b.textContent,G.mode,!!B.saved()];b.click();const two=[a.textContent,b.textContent,G.mode];return {one,two}`);
  check('저장이 있으면 긴 도입도 한 번 더 눌러야 하고, 다른 단추를 누르면 확인이 옮겨감',
    r.one.join() === '기록을 지우고 처음부터?,버스에서 내린다,title,true' && r.two.join() === '도입 전체 읽고 시작,기록을 지우고 처음부터?,title', JSON.stringify(r));

  await boot(true);
  const full = await play('goFull');
  check('긴 길: 정류장부터 대사 열여섯 줄 뒤에 종을 칠지 물음', full.ok && full.before.length === 16 && full.before[0].includes('카사누이'), String(full.before.length));
  check('긴 길: 첫째 밤 12호실, 남는 기록의 모양과 들은 말이 짧은 길과 같음', night1(full) && full.keys === short.keys && full.heard.join() === short.heard.join(), JSON.stringify([full.heard, short.heard]));
  check('긴 길은 start_full 로 셈', full.s2.join() === 'visit,start_full,first_choice,night1', full.s2.join());

  await boot(true);
  const no = await play('go', '그만둔다');
  check('짧은 길에서 종을 치지 않아도 체크인을 마치고 첫째 밤', night1(no) && has(no.after, '숙박부에 적을게요') && no.heard.join() === 'k_p7' && no.s2.includes('first_choice'), JSON.stringify([no.heard, no.s2]));
}
const DESK = { width: 1280, height: 900, deviceScaleFactor: 2, mobile: false };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 3, mobile: true };
const gone = () => (gap ? (gap >= 999 ? ', 13호실에서 달아나는 동안 손님과 같은 방에 선 적 없음' : `, 13호실에서 달아날 때 손님과 가장 가까웠던 거리 ${gap}px(잡히는 거리 11px)`) : '');
const walk = (label, metrics, o) => async () => {
  const s = await route(label, metrics, o);
  sums.push(`${label}: 대사 ${s.lines}줄, 게임 내 ${Math.floor(s.ticks / 3600)}분 ${Math.round(s.ticks / 60) % 60}초` + (o.die ? `, ${retryNote}` : '') + gone());
};
const JOBS = [
  () => intro('데스크톱 · 도입', DESK),
  () => intro('아이폰 390 · 도입', PHONE),
  () => intro('아이폰 360 · 도입', { width: 360, height: 740, deviceScaleFactor: 3, mobile: true }),
  walk('데스크톱 · 비 그침', DESK, { eat: [0, 0], sign: 0, answer: 1, tear: 1, give: 1, expect: 'rain', shots: 1, tw2: 1, hold: 'key' }),
  walk('데스크톱 · 아침 버스', DESK, { eat: [1, 0], sign: 1, answer: 0, tear: 0, give: 0, expect: 'bus', wrong: 1, die: 1 }),
  walk('데스크톱 · 단골', DESK, { eat: [1, 1], sign: 1, answer: 1, expect: 'regular' }),
  walk('아이폰 390 · 우산', PHONE, { eat: [0, 1], sign: 0, answer: 1, tear: 0, give: 1, expect: 'umbrella', shots: 1, hold: 'touch' }),
  walk('데스크톱 · 혼자 나온 아침 버스', DESK, { eat: [0, 0], sign: 0, answer: 1, tear: 1, give: 0, expect: 'bus', ch2: 1 }),
  () => narrow('아이폰 375×667', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true }),
  () => narrow('아이폰 360×740', { width: 360, height: 740, deviceScaleFactor: 3, mobile: true }),
  () => narrow('아이폰 SE 사파리 툴바 375×548', { width: 375, height: 548, deviceScaleFactor: 2, mobile: true }),
  async () => { const s = await matrix('데스크톱 · 이상 현상 표', DESK); sums.push(`데스크톱 · 이상 현상 표: 대사 ${s.lines}줄`); },
];
// 오래 걸리는 갈래가 한 자리에 몰리지 않게 나눈다
const LANES = [[11], [3, 8, 0], [4, 9, 1], [6, 10, 2], [7, 5]];
let fatal = null;
const sums = [];
let errors = [];
if (LEAD) {
  const done = await Promise.all(LANES.map((l, i) => new Promise((ok) => {
    const kid = fork(import.meta.filename, [...process.argv.slice(2), `--part=${i}:${l.join()}`]);
    let got = null;
    kid.on('message', (m) => { got = m; });
    kid.on('exit', (code) => ok(got || { jobs: [], errors: [], fatal: `갈래 ${l.join()} 가 결과 없이 끝남(종료 ${code})` }));
  })));
  // 갈래 번호 차례로 모은다(한 브라우저로 돌릴 때와 같은 차례)
  for (const j of done.flatMap((d) => d.jobs).sort((a, b) => a.i - b.i)) { results.push(...j.results); DECKS.push(...j.decks); sums.push(...j.sums); }
  errors = done.flatMap((d) => d.errors);
  const f = done.find((d) => d.fatal);
  if (f) fatal = new Error(f.fatal);
  else if (done.flatMap((d) => d.jobs).length !== JOBS.length) fatal = new Error('돌지 않은 갈래가 있음');
} else {
  const jobs = [];
  try {
    for (const i of PART ? PART[1].split(',').map(Number) : JOBS.keys()) {
      const n = [results.length, DECKS.length, sums.length];
      gap = null;
      await JOBS[i]();
      jobs.push({ i, results: results.slice(n[0]), decks: DECKS.slice(n[1]), sums: sums.slice(n[2]) });
    }
  } catch (e) { fatal = e; }
  errors = C.errors;
  await C.close();
  if (PART) {
    await new Promise((ok) => process.send({ jobs, errors, fatal: fatal && (fatal.stack || fatal.message) }, ok));
    process.exit(0);
  }
}
if (!fatal) {
  view = '섞인 순서';
  const d0 = JSON.stringify(DECKS[0].deck);
  check('첫째 밤 이상 현상 순서가 씨앗 고정으로 갈래마다 같음', DECKS.length === 6 && DECKS.every((d) => JSON.stringify(d.deck) === d0), DECKS.map((d) => d.label + ':' + d.deck.slice(0, 5).join('/')).join(' | '));
  check('첫째 밤 순서는 섞였고(고정 순서와 다름) 첫 판정은 문패 13', DECKS[0].deck[0] === 'twin' && DECKS[0].deck.join() !== SEQ1.join() && DECKS[0].deck.length === SEQ1.length, DECKS[0].deck.join());
  sums.push('첫째 밤 이상 현상 순서: ' + DECKS[0].deck.map((t) => t || '-').join(' '));
}
view = '공통';
check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' / '));
sums.forEach((l) => console.log(l));
const bad = results.filter((x) => !x.ok);
console.log(`확인 ${results.length}개 가운데 통과 ${results.length - bad.length}, 실패 ${bad.length}`);
if (fatal) console.log('중단: ' + fatal.message.split('\n').slice(0, 3).join(' | '));
console.log(bad.length || fatal ? '결과: 실패' : '결과: 통과');
process.exit(bad.length || fatal ? 1 : 0);
