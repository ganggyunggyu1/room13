// 이벤트 삽화(img/cg/)와 도트 그림의 동작 계약 검사.
// 쓰는 법: node tools/cgtest.mjs [--shots[=폴더]] [--only=이름,이름]
// 삽화는 놀이를 바꾸지 않는다: 그림이 있든 없든 대사, 누르는 횟수, 난수, 저장이 같아야 한다.
// 파일이 아직 없으면 '이미지 누락'으로 따로 세고(종료 코드 2), 동작이 어긋나면 '실패'로 센다(종료 코드 1).
// --shots 를 주면 390×844 폰과 1280×900 PC 의 삽화, 도트 장면을 폴더에 남긴다. --only 는 고치는 동안 일부 갈래(JOBS 의 이름)만 돌릴 때 쓴다.
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { open, sleep } from './cdp.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const arg = process.argv.find((a) => a.startsWith('--shots'));
const SHOTS = arg ? path.resolve(arg.split('=')[1] || path.join(ROOT, 'test-shots', 'cg')) : '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const NAMES = ['photo-yoon', 'bell-smile', 'bell-stop', 'key-door', 'photo-me', 'umbrella'];
const missing = NAMES.filter((n) => { const f = path.join(ROOT, 'img', 'cg', `${n}.webp`); return !existsSync(f) || statSync(f).size === 0; });

const results = [];
const checker = (view) => (name, ok, detail = '') => {
  results.push({ view, name, ok: !!ok });
  if (!ok) console.log(`  실패 [${view}] ${name} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
};

// 페이지보다 먼저 들어가는 준비: 난수 씨앗 고정과 부른 횟수, 실시간 루프 끄기, 삽화 요청을 막거나(fail) 붙잡아 두기(hold).
const INIT = `(()=>{let a=13>>>0;window.__rn=0;Math.random=()=>{window.__rn++;a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 window.requestAnimationFrame=()=>0;
 const how=new URLSearchParams(location.search).get('cg')||'';window.__req=[];window.__held=[];
 const d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
 Object.defineProperty(HTMLImageElement.prototype,'src',{configurable:true,enumerable:true,get(){return d.get.call(this)},set(v){
  if(!/img\\/cg\\//.test(v))return d.set.call(this,v);
  window.__req.push(v.replace(/^.*\\/|\\.webp.*$/g,''));
  if(how==='fail'){setTimeout(()=>this.dispatchEvent(new Event('error')),0);return}
  if(how==='hold'){window.__held.push(()=>d.set.call(this,v));return}
  d.set.call(this,v)}});
})()`;
const BOT = `const G=window.__13,$=id=>document.getElementById(id);const B={taps:0,lines:[],want:{},n:0};window.__bot=B;
const kd=c=>window.dispatchEvent(new KeyboardEvent('keydown',{code:c})),ku=c=>window.dispatchEvent(new KeyboardEvent('keyup',{code:c}));
const zz=ms=>new Promise(r=>setTimeout(r,ms));
B.tk=n=>{G.tick(n);B.n+=n};B.tap=c=>{kd(c);ku(c);B.taps++;B.tk(1)};B.keep=(c,n)=>{kd(c);B.tk(n);ku(c)};B.kd=kd;B.ku=ku;
B.cg=()=>{const c=$('cg'),i=c&&!c.hidden&&c.querySelector('img.on');return i&&i.naturalWidth?i.dataset.n:''};
B.face=()=>{const e=document.querySelector('#vn .who.on');return $('vn').hidden||!e?'':e.dataset.f};
B.wcg=async n=>{for(let i=0;i<100;i++){if(B.cg()===n)return true;await zz(30)}return false};
B.ready=async n=>{for(let i=0;i<100;i++){if(G.cg&&G.cg.ready.includes(n))return true;await zz(30)}return false};
// 대사를 넘긴다. stop 이 들어 있는 줄이 다 찍히면 멈춘다. 넘긴 줄마다 [글, 그때 뜬 삽화, 표정] 을 적는다.
B.until=stop=>{let g=0;while(g++<6000){const m=G.mode;if(m==='chap'||m==='outro'||m==='fade'){B.tk(1);continue}if(m!=='msg')return false;
 if($('more').hidden&&!$('choices').children.length){B.tap('KeyZ');continue}
 const t=$('msgT').textContent;if(stop&&t.includes(stop))return true;B.lines.push([t,B.cg(),B.face()]);
 const ch=[...$('choices').children];if(ch.length){let i=0;for(const k in B.want)if(t.includes(k))i=ch.findIndex(b=>b.textContent===B.want[k]);B.tk(24);let q=0;while(ch.findIndex(b=>b.classList.contains('sel'))!==i&&q++<9)B.tap('ArrowRight');B.tap('KeyZ')}else B.tap('KeyZ')}return false};
B.settle=()=>B.until('');
B.put=(o,x,y,d)=>{Object.assign(G.S,o);G.S.x=x*16+8;G.S.y=y*16+12;G.S.dir=d;G.S.an=null;G.S.en={on:false};G.S.hidden=null;G.tick(0)};
B.spy=n=>{const f=G.sfx[n],c=[];G.sfx[n]=(...a)=>{c.push(a);return f(...a)};c.off=()=>{G.sfx[n]=f};return c};
const box=e=>{const q=e.getBoundingClientRect();return {l:q.left,t:q.top,r:q.right,b:q.bottom,w:q.width,h:q.height}};
const hit=(a,b)=>a.l<b.r-1&&a.r>b.l+1&&a.t<b.b-1&&a.b>b.t+1;
// 지금 화면의 자리: 그림 칸, 대사 상자, 무대, 종(배경 그림 속 자리를 화면 자리로 바꾼 것)
B.lay=()=>{const st=box($('stage')),ms=box($('msg')),c=B.cg(),el=c?$('cg'):$('vn'),art=box(el),bg=document.querySelector('#vn .bg'),q=box(bg);
 const s=Math.max(q.w/bg.naturalWidth,q.h/bg.naturalHeight),iw=bg.naturalWidth*s,ih=bg.naturalHeight*s,p=getComputedStyle(bg).objectPosition.split(' ').map(v=>parseFloat(v)/100);
 const bx=q.l+(q.w-iw)*p[0],by=q.t+(q.h-ih)*p[1],bell={l:bx+iw*.848,r:bx+iw*.968,t:by+ih*.785,b:by+ih*.932};
 const m=$('msg'),chs=[...$('choices').children].map(box);
 return {st,ms,art,bell,cg:c,over:m.scrollHeight>m.clientHeight+1||[$('msgT'),...$('choices').children].some(e=>{const z=box(e);return z.b>ms.b+1||z.r>ms.r+1}),
  inside:ms.t>=st.t-1&&ms.b<=st.b+1&&ms.l>=st.l-1&&ms.r<=st.r+1,clear:!hit(ms,art),bellIn:bell.l>=art.l-1&&bell.r<=art.r+1&&bell.b<=art.b+1,bellClear:!hit(ms,bell)&&chs.every(z=>!hit(z,bell)),ab:box(document.querySelector('.ab .a')).t,abIn:box(document.querySelector('.ab .a')).b<=innerHeight+1&&(!box(document.querySelector('.ab .a')).h||!hit(box(document.querySelector('.ab .a')),st)),sw:document.documentElement.scrollWidth,iw:innerWidth,ih:innerHeight}};
return 1;`;
const PRE = 'const B=window.__bot,G=window.__13,$=id=>document.getElementById(id);';

const DESK = { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false };
const PHONE = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };

async function browser(i) {
  const C = await open(ROOT, { port: 5710 + i, dbg: 9710 + i });
  await C.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  const ev = (code) => C.ev(PRE + code);
  // 새 프로필처럼 열고, 단추를 눌러 새 판을 시작한다
  const boot = async (metrics, { how = '', btn = 'go' } = {}) => {
    await C.send('Page.navigate', { url: 'about:blank' });
    await sleep(150);
    await C.send('Storage.clearDataForOrigin', { origin: C.base.replace(/\/$/, ''), storageTypes: 'local_storage' });
    await C.go(`index.html${how ? `?cg=${how}` : ''}`, metrics);
    await C.ev(BOT);
    if (btn) await ev(`$('nm').value='서리';$('nk').value='리야';$('${btn}').click();return 1`);
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    await ev('const R=Math.random;Math.random=()=>.5;G.tick(0);Math.random=R;return 1');
    await sleep(320);
    await C.shot(path.join(SHOTS, `${name}.png`));
  };
  return { C, ev, boot, shot };
}
const at = (sub, cg) => `const ok=B.until('${sub}');const seen=${cg ? `await B.wcg('${cg}')` : 'true'};B.tk(26);return {ok,seen,cg:B.cg(),face:B.face(),vn:!$('vn').hidden,l:B.lay()}`;

/* ---------- 도입: 짧은 길과 긴 길, 자리 잡기 ---------- */
async function introCase(b, label, metrics, btn, tag) {
  const check = checker(label);
  const { ev, boot, shot } = b;
  const mob = metrics.mobile;
  await boot(metrics, { btn: '' });
  const tops = [];
  await ev(`window.__bell=B.spy('bell');$('nm').value='서리';$('nk').value='리야';$('${btn}').click();return 1`);
  const seat = (name, r) => {
    const { l } = r;
    check(`${name}: 그림은 4:3 이고 크게 보임(폰은 무대 폭 그대로, PC는 무대 폭의 3/4 이상)`, Math.abs(l.art.w / l.art.h - 4 / 3) < 0.02 && l.art.w >= l.st.w * (mob ? 0.98 : 0.75), JSON.stringify([l.art, l.st]));
    check(`${name}: 대사 상자는 그림 밖, 무대 안에 있고 글이 넘치지 않음`, l.clear && l.inside && !l.over, JSON.stringify(l));
    tops.push(l.ab);
    check(`${name}: 가로로 넘치지 않고 대사와 조사 단추가 화면 안에 있음`, l.sw <= l.iw && l.ms.b <= l.ih && (!mob || l.abIn), JSON.stringify([l.sw, l.iw, l.ms.b, l.ih, l.abIn]));
  };
  const full = btn === 'goFull';
  if (full) { const r0 = await ev(at('우산 없이 걸었다')); check('긴 길: 사진 이야기 전에는 삽화가 없음', r0.ok && r0.cg === '', r0.cg); }
  let r = await ev(at(full ? '마지막으로 보낸 사진' : '마지막 사진', 'photo-yoon'));
  check('마지막 사진 이야기에 윤슬의 사진이 뜸', r.ok && r.cg === 'photo-yoon', r.cg);
  seat('사진', r); await shot(`${tag}-01-photo-yoon`);
  r = await ev(at('어서 오세요'));
  check('인사할 때는 사진이 걷히고 코하쿠가 웃는 얼굴로 나옴', r.ok && r.cg === '' && r.vn && r.face === 'smile', JSON.stringify([r.cg, r.face]));
  seat('코하쿠', r); await shot(`${tag}-02-greet`);
  r = await ev(at(full ? '사진을 내밀었다' : '이 사진, 13호실 앞', 'photo-yoon'));
  check('사진을 내밀 때 다시 보임', r.ok && r.cg === 'photo-yoon', r.cg);
  r = await ev(at('묵은 적 없어요'));
  check('직원이 대답할 때는 사진이 걷힘', r.ok && r.cg === '' && r.vn, r.cg);
  r = await ev(at('종을 쳐 볼까'));
  check('종을 칠지 묻는 동안 놋쇠 종이 온전히 보이고 대사와 선택 단추에 가리지 않음', r.ok && r.cg === '' && r.l.bellIn && r.l.bellClear, JSON.stringify(r.l));
  seat('종 앞', r); await shot(`${tag}-03-bell-ask`);
  r = await ev(at('한 번 더 쳐 볼까')); check('첫 종에는 삽화 없이 놀란 얼굴', r.ok && r.cg === '' && r.face === 'surprised', JSON.stringify([r.cg, r.face]));
  r = await ev(at('듣고 있어요', 'bell-smile'));
  check("두 번째 종 '네, 네!' 에 웃는 삽화", r.ok && r.cg === 'bell-smile', r.cg);
  seat('웃는 종', r); await shot(`${tag}-04-bell-smile`);
  r = await ev(at('세 번째로 손을 뻗자', 'bell-stop'));
  check('세 번째로 손을 뻗을 때 종을 막는 삽화', r.ok && r.cg === 'bell-stop', r.cg);
  seat('막는 손', r); await shot(`${tag}-05-bell-stop`);
  r = await ev(at('두 번까지만요') );
  check('경고가 끝날 때까지 막는 삽화가 이어짐', r.ok && r.cg === 'bell-stop' && r.face === 'eerie', JSON.stringify([r.cg, r.face]));
  r = await ev(`B.tap('KeyZ');const t=G.line.text;const cg=B.cg();B.settle();return {t,cg,bells:window.__bell.length,mode:G.mode,m:G.S.m,night:G.S.night,vn:!$('vn').hidden,art:$('stage').className,heard:G.S.P.heard,ab:document.querySelector('.ab .a').getBoundingClientRect().top}`);
  if (mob) check('그림이 뜨든 걷히든 조사 단추 자리가 그대로이고 무대에 덮이지 않음', tops.every((t) => Math.abs(t - r.ab) < 1.5), JSON.stringify([tops, r.ab]));
  check('경고 다음 줄에서 삽화가 풀림', r.cg === '', JSON.stringify(r));
  check('종소리는 두 번뿐(세 번째 소리 없음)', r.bells === 2, String(r.bells));
  check('도입이 끝나면 그림 자리가 걷히고 첫째 밤 놀이 화면', r.mode === 'play' && r.m === 'r12' && r.night === 1 && !r.vn && !/\b(art|cast)\b/.test(r.art) && r.heard.join() === 'k_p6,k_p7', JSON.stringify(r));
}

/* ---------- 그림이 없거나 늦거나 빨리 넘길 때 ---------- */
async function loading(b) {
  const check = checker('불러오기');
  const { ev, boot, C } = b;
  const run = async (how) => {
    await boot(PHONE, { how });
    return ev(`await B.ready('photo-yoon');B.settle();const L=B.lines.map(l=>l[0]);return {L,cgs:[...new Set(B.lines.map(l=>l[1]))],taps:B.taps,n:B.n,rn:window.__rn,cp:G.cp,vlog:G.vlog.join(),mode:G.mode,faces:B.lines.map(l=>l[2]).join()}`);
  };
  const ok = await run('');
  const fail = await run('fail');
  check('삽화를 하나도 못 받아도 도입을 끝까지 읽고 첫째 밤에 닿음', fail.mode === 'play' && fail.cgs.join() === '', JSON.stringify(fail.cgs));
  check('그림이 있든 없든 대사, 누른 횟수, 시간, 난수, 저장, 음성, 표정이 같음', ok.L.join('|') === fail.L.join('|') && ok.taps === fail.taps && ok.n === fail.n && ok.rn === fail.rn && ok.cp === fail.cp && ok.vlog === fail.vlog && ok.faces === fail.faces, JSON.stringify([ok.taps, fail.taps, ok.rn, fail.rn, ok.cp === fail.cp]));
  await boot(PHONE, { how: 'hold' });
  let r = await ev(`const ok=B.until('마지막 사진');return {ok,cg:B.cg(),vn:!$('vn').hidden,bg:document.querySelector('#vn .bg').naturalWidth,req:window.__req.slice()}`);
  check('받는 동안에는 원래 장면(배경 그림)이 그대로 보임', r.ok && r.cg === '' && r.vn && r.bg > 0, JSON.stringify(r));
  check('처음에는 바로 다음 삽화 한 장만 미리 받음', r.req.join() === 'photo-yoon', r.req.join());
  r = await ev(`window.__held.shift()();const late=await B.wcg('photo-yoon');return {late,line:G.line.text}`);
  check('그 대사가 아직 떠 있으면 늦게 온 그림이 그 자리에서 나타남', r.late && r.line.includes('마지막 사진'), JSON.stringify(r));
  await boot(PHONE, { how: 'hold' });
  r = await ev(`B.until('묵은 적 없어요');const t0=G.line.text,h=window.__held.splice(0);h.forEach(f=>f());await B.ready('photo-yoon');await new Promise(r=>setTimeout(r,80));B.tk(2);return {n:h.length,rd:G.cg.ready.includes('photo-yoon'),cg:B.cg(),t0,t1:G.line.text}`);
  check('빨리 넘겨 지나간 뒤에 도착한 그림은 다른 대사 위에 뜨지 않음', r.n > 0 && r.rd && r.cg === '' && r.t0 === r.t1, JSON.stringify(r));
  await boot(PHONE, { btn: '' });
  r = await ev(`await B.ready('photo-yoon');return window.__req.slice()`);
  check('제목 화면에서는 첫 삽화만 받음', r.join() === 'photo-yoon', r.join());
  const errs = C.errors.filter((e) => !missing.some((n) => e.includes(n)));
  check('예외와 콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' / '));
}

/* ---------- 놀이 중의 삽화와 인물 컷 ---------- */
async function scenes(b, label, metrics, tag) {
  const check = checker(label);
  const { ev, boot, shot } = b;
  await boot(metrics);
  await ev(`B.want={'종을 쳐 볼까':'그만둔다'};B.settle();return 1`);
  const base = `{day:0,tw:null,inv:['손전등','심야 숙박 안내','11호 열쇠'],pass:0}`;
  // 첫째 밤: 열쇠를 받고 처음 나선 복도에서 11호 문패가 13으로 바뀐다
  let r = await ev(`const S=G.S;Object.assign(S.P,{light:1});B.put({m:'lobby',night:1,clock:0},4,4,3);S.F={vh:1,vl:1};S.inv=['손전등','심야 숙박 안내'];B.lines=[];B.tap('KeyZ');B.settle();
    const L=B.lines.slice(-2);const got=S.inv.includes('11호 열쇠');await B.ready('key-door');return {got,L,req:window.__req.includes('key-door')}`);
  check('11호 열쇠를 받으면 열쇠 삽화를 미리 받음', r.got && r.req, JSON.stringify(r));
  r = await ev(`const S=G.S,c=$('cut');S.x=2*16+8;S.y=2*16+12;B.kd('ArrowUp');let n=0;while(S.m!=='hall'&&n++<200)B.tk(1);B.ku('ArrowUp');B.settle();B.tk(1);const an=S.an,pass=S.pass,rn=()=>window.__rn;
    n=0;B.kd('ArrowLeft');while(S.x>44&&n++<600)B.tk(1);B.ku('ArrowLeft');B.tap('ArrowUp');B.tk(40);const near=!c.hidden,x0=S.x;
    let seen=0,play=true;B.kd('ArrowRight');while(c.hidden&&n++<2000)B.tk(1);B.ku('ArrowRight');seen=c.hidden?0:1;return {an,near,seen,x0,pass,save0:JSON.stringify(S).includes('cut')}`);
  await sleep(400); await shot(`${tag}-06-key-corridor`);
  r = await ev(`const S=G.S,c=$('cut'),{an,near,x0,pass}=${JSON.stringify(r)};let seen=${r.seen},play=G.mode==='play';B.kd('ArrowRight');for(let i=0;i<300;i++){if(i===90)B.ku('ArrowRight');B.tk(1);if(!c.hidden)seen++;if(G.mode!=='play')play=false}
    B.kd('ArrowLeft');B.tk(90);B.ku('ArrowLeft');B.kd('ArrowRight');B.tk(90);B.ku('ArrowRight');const again=!c.hidden;
    return {an,near,seen,play,again,moved:Math.round(S.x-x0),pass:S.pass===pass,same:S.an.t===an.t&&S.an.to===an.to,plate:G.plate(2),cg:B.cg(),save:JSON.stringify(S).includes('cut')}`);
  check('첫 복도: 13으로 바뀐 11호 문 앞에서는 아무것도 먼저 알려 주지 않음', r.an && r.an.t === 'twin' && r.an.to === 'r11' && r.plate === '13' && !r.near, JSON.stringify(r));
  check('첫 복도: 돌아서면 열쇠와 문이 구석에 짧게 비치고 저절로 사라짐(한 번만)', r.seen > 120 && r.seen < 200 && !r.again, JSON.stringify(r));
  check('첫 복도: 비치는 동안에도 놀이 화면 그대로 걷고, 기록과 이상 현상은 그대로', r.play && r.moved > 40 && r.pass && r.same && r.cg === '' && !r.save, JSON.stringify(r));
  r = await ev(`B.tap('KeyX');for(let i=0;i<60&&[...document.querySelectorAll('#invL img')].some(e=>e.hidden);i++)await new Promise(r=>setTimeout(r,30));const a=[...document.querySelectorAll('#invL img')].map(i=>i.dataset.n+(i.naturalWidth&&!i.hidden?'':'!'));$('invS').scrollTop=1e4;window.__a=a;return 1`);
  await shot(`${tag}-11-inventory`);
  r = await ev(`const a=window.__a;B.tap('KeyX');const keep=G.S.an;G.S.an={t:'none',from:'r12'};B.tap('KeyX');const b=[...document.querySelectorAll('#invL img')].map(i=>i.dataset.n);B.tap('KeyX');G.S.an=keep;return {a,b,mode:G.mode}`);
  check('소지품의 11호 열쇠에는 그 복도에서만 그림이 붙음', r.a.join() === 'key-door' && r.b.length === 0 && r.mode === 'play', JSON.stringify(r));
  r = await ev(`B.put({m:'hall'},2,2,3);G.S.an={t:'twin',to:'r11',from:'lobby'};G.S.pass=1;B.tap('KeyZ');const ok=B.until('손잡이를 잡았다');await B.wcg('key-door');return {ok,cg:B.cg(),l:B.lay()}`);
  check('바뀐 문의 손잡이를 잡는 기존 대사에 열쇠와 문 삽화', r.ok && r.cg === 'key-door' && r.l.clear, JSON.stringify([r.ok, r.cg]));
  await shot(`${tag}-06-key-door`);
  await ev(`B.settle();return 1`);
  r = await ev(`B.put(${base},2,2,3);Object.assign(G.S,{m:'hall',night:2,clock:4});G.S.an={t:'twin',to:'r11',from:'r12'};G.S.pass=5;B.tap('KeyZ');const ok=B.until('손잡이를 잡았다');await new Promise(r=>setTimeout(r,60));const c=B.cg();B.settle();return {ok,c}`);
  check('다른 밤에 바뀐 문에서는 열쇠 삽화가 나오지 않음', r.ok && r.c === '', JSON.stringify(r));
  // 둘째 밤 금고
  r = await ev(`const S=G.S;S.P.safe=0;S.P.key13=0;B.put(${base},6,6,3);Object.assign(S,{m:'r14',night:2,clock:4});S.F={vh:1,vl:1,hint:1,tw:1};await B.ready('photo-yoon');B.tap('KeyZ');for(const [i,c] of [...'0313'].entries()){for(let k=0;k<+c;k++)B.tap('ArrowUp');if(i<3)B.tap('ArrowRight')}B.tap('KeyZ');const ok=B.until('사진 속 윤슬');await B.wcg('photo-yoon');const c=B.cg();B.settle();B.tap('KeyX');const inv=[...document.querySelectorAll('#invL img')].map(i=>i.dataset.n);B.tap('KeyX');return {ok,c,after:B.cg(),inv,has:S.inv.includes('윤슬의 사진')}`);
  check('금고에서 꺼낸 사진을 다시 보고, 소지품에서도 볼 수 있음', r.ok && r.has && r.c === 'photo-yoon' && r.after === '' && r.inv.includes('photo-yoon'), JSON.stringify(r));
  // 13호실의 노란 우산
  r = await ev(`const S=G.S;S.P.umb=0;B.put({m:'r13'},1,3,3);S.F.v13=1;B.want={'옷장 안에서 대답을':'대답한다'};B.tap('KeyZ');const ok=B.until('노란 우산이 하나');await B.wcg('umbrella');const c1=B.cg();return {ok,c1,l:B.lay()}`);
  check('검은 우산 사이 노란 우산을 찾을 때 삽화', r.ok && r.c1 === 'umbrella' && r.l.clear, JSON.stringify([r.ok, r.c1]));
  await shot(`${tag}-08-umbrella`);
  r = await ev(`const a=B.until('「윤슬」'),c2=B.cg(),b=B.until('똑, 똑, 똑'),c3=B.cg();B.settle();return {a,c2,b,c3,umb:G.S.P.umb,ans:G.S.P.ans}`);
  check('손잡이 이름까지 보이고, 옷장 소리가 나면 걷힘', r.a && r.c2 === 'umbrella' && r.b && r.c3 === '' && r.umb === 1 && r.ans === 1, JSON.stringify(r));
  // 둘째 낮 휴대폰
  r = await ev(`const S=G.S;B.put({m:'lobby',day:2,night:2},6,5,0);S.F={vl:1,vh:1,tome:1};await B.ready('photo-me');B.tap('KeyZ');const a=B.until('사진첩이 비어'),c0=B.cg(),b=B.until('한 장만 남았다');await B.wcg('photo-me');return {a,c0,b,c1:B.cg(),l:B.lay()}`);
  check("돌려받은 휴대폰의 '한 장만 남았다'에 주인공이 찍힌 사진", r.a && r.c0 === '' && r.b && r.c1 === 'photo-me' && r.l.clear, JSON.stringify([r.c0, r.c1]));
  await shot(`${tag}-07-photo-me`);
  r = await ev(`const a=B.until('챙기셨나요'),c=B.cg(),f=B.face();B.settle();return {a,c,f,vn:!$('vn').hidden}`);
  check('순경이 다시 말하면 사진이 걷히고 순경이 보임', r.a && r.c === '' && r.f === 'cop' && !r.vn, JSON.stringify(r));
  // 셋째 밤과 정문
  r = await ev(`const S=G.S;Object.assign(S.P,{ans:1,gave:0,torn:0,umb:1,power:1});B.put({m:'lobby',day:0,night:3,clock:9,tw:null},7,6,0);S.F={vh:1,vl:1,tw:1,fin:1,dawn:1,vf:1,last:1,bellN:2};B.tap('KeyZ');B.want={'나갈까':'아직'};const ok=B.until('나갈까'),f=B.face(),nm=$('msg').dataset.name,sel=G.line.sel;return {ok,f,nm,sel,l:B.lay()}`);
  check('정문 앞에 기다리는 사람은 얼굴을 가린 채로만 보임(이름 없음, 기본 선택 없음)', r.ok && r.f === 'sis-hidden' && r.nm === '' && r.sel === -1 && r.l.inside && !r.l.over, JSON.stringify(r));
  await shot(`${tag}-10-gate`);
  r = await ev(`B.tk(30);B.tap('ArrowRight');B.tap('ArrowRight');B.tap('KeyZ');B.settle();const v1=!$('vn').hidden;const S=G.S;S.P.ans=0;B.tap('KeyZ');const ok=B.until('나갈까'),f=B.face();B.tk(30);B.tap('ArrowRight');B.tap('ArrowRight');B.tap('KeyZ');B.settle();return {v1,ok,f,mode:G.mode}`);
  check('대답한 적이 없으면 정문에 아무도 보이지 않음', !r.v1 && r.ok && r.f === '' && r.mode === 'play', JSON.stringify(r));
  r = await ev(`const S=G.S;S.F={vh:1,vl:1};S.P.ans=0;B.put({m:'hall',night:3,clock:7,tw:null,pass:3},20,3,2);S.F.tw=0;let n=0;window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowRight'}));while(S.m!=='lobby'&&n++<200)B.tk(1);window.dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight'}));const ok=B.until('두 사람이 서 있다'),d=$('vn').dataset.mood,duo=$('vn').classList.contains('duo'),vn=!$('vn').hidden;return {ok,d,duo,vn,tw:!!S.tw,l:B.lay()}`);
  check('셋째 밤 카운터의 두 사람은 똑같은 그림자 둘로만 보임(어느 쪽인지 드러내지 않음)', r.ok && r.vn && r.duo && r.tw, JSON.stringify(r));
  await shot(`${tag}-09-two-clerks`);
  r = await ev(`B.settle();return {vn:!$('vn').hidden,duo:$('vn').classList.contains('duo'),art:$('stage').className,mode:G.mode}`);
  check('두 사람 컷은 대사가 끝나면 걷힘', !r.vn && !r.duo && r.mode === 'play' && !/\b(art|cast)\b/.test(r.art), JSON.stringify(r));
  // 그림 없는 대사는 원래 화면 그대로: 무대 4:3, 대사 상자는 무대 아래쪽
  r = await ev(`const S=G.S;B.put({m:'r12',night:2,tw:null},8,5,0);S.F={vh:1,vl:1};B.tap('KeyZ');B.until('보리차');const l=B.lay(),b=$('stage').className;B.settle();return {l,b}`);
  check('그림 없는 대사는 4:3 무대 안 아래쪽에 그대로 뜸', Math.abs(r.l.st.w / r.l.st.h - 4 / 3) < 0.02 && r.l.inside && r.l.st.b - r.l.ms.b < r.l.st.h * 0.05 && !/\b(art|cast)\b/.test(r.b), JSON.stringify([r.l.st, r.l.ms, r.b]));
}

/* ---------- 도트 그림 ---------- */
async function pixels(b, label, metrics, tag) {
  const check = checker(label);
  const { ev, boot, shot } = b;
  await boot(metrics);
  await ev(`B.want={'종을 쳐 볼까':'그만둔다'};B.settle();
    B.look=(o,x,y,d)=>{B.put({tw:null,night:2,day:0,clock:4,...o},x,y,d);G.S.F={vh:1,vl:1,tw:1,hint:1,k11:1,...(o.F||{})};if(o.an)G.S.an=o.an;if(o.en)G.S.en=o.en;const R=Math.random;let n=0;Math.random=()=>{n++;return .5};G.tick(0);Math.random=R;
      const D=$('cv').getContext('2d').getImageData(0,0,320,240).data,set=new Set();let sum=0,warm=0,cool=0;for(let i=0;i<D.length;i+=4){const r=D[i],g=D[i+1],b=D[i+2];set.add(r<<16|g<<8|b);sum+=r+g+b;if(r>60&&r>b*1.6)warm++;if(b>40&&b>r*1.25)cool++}return {n,colors:set.size,mean:+(sum/D.length*4/3).toFixed(2),warm,cool}};return 1`);
  const P1 = `Object.assign(G.S.P,{light:1,power:1,umb:0,ans:0});`;
  const P0 = `Object.assign(G.S.P,{light:1,power:0,umb:0,ans:0});`;
  const hall = await ev(`${P1}return B.look({m:'hall'},9,3,3)`); await shot(`${tag}-20-hall-night`);
  const dark = await ev(`${P0}return B.look({m:'hall'},9,3,1)`); await shot(`${tag}-21-hall-blackout`);
  const day = await ev(`${P1}return B.look({m:'hall',day:1},9,3,0)`); await shot(`${tag}-22-hall-day`);
  check('복도: 황동빛과 창가 푸른빛이 함께 보임', hall.warm > 1500 && hall.cool > 60, JSON.stringify(hall));
  check('낮, 불 켜진 밤, 정전의 밝기 차이가 뚜렷함', day.mean > hall.mean * 1.4 && hall.mean > dark.mean * 2, JSON.stringify([day.mean, hall.mean, dark.mean]));
  check('그림은 난수를 전과 같은 만큼만 씀(손전등 떨림 한 번, 낮에는 0)', hall.n === 1 && dark.n === 1 && day.n === 0, JSON.stringify([hall.n, dark.n, day.n]));
  const lobby = await ev(`${P1}return B.look({m:'lobby'},7,5,3)`); await shot(`${tag}-23-lobby-night`);
  const r12 = await ev(`${P1}return B.look({m:'r12'},4,4,3)`); await shot(`${tag}-24-room12`);
  await ev(`${P1}return B.look({m:'hall',en:{on:true,m:'hall',x:12*16+8,y:3*16+12,mode:'chase',path:[],rt:0,idle:9,reloc:22,follow:null}},7,3,2)`); await shot(`${tag}-25-guest`);
  await ev(`${P1}return B.look({m:'lobby',day:2,F:{vl:1}},9,6,1)`); await shot(`${tag}-26-lobby-day`);
  await ev(`${P1}return B.look({m:'r13'},4,4,3)`); await shot(`${tag}-27-room13`);
  check('질감: 장면마다 색이 충분히 다양함(밋밋한 네모가 아님)', hall.colors > 900 && lobby.colors > 900 && r12.colors > 700, JSON.stringify([hall.colors, lobby.colors, r12.colors]));
  // 걸음마다 손발이 바뀌고, 네 방향이 서로 다르다
  const w = await ev(`Object.assign(G.S.P,{light:0});const sp=(d,f)=>{B.put({m:'hall',day:1,tw:null},9,3,d);G.S.fr=f;G.S.moving=f>0;const R=Math.random;Math.random=()=>.5;G.tick(0);Math.random=R;const S=G.S,[cx,cy]=G.cam();return [...$('cv').getContext('2d').getImageData(Math.round(S.x-cx)-9,Math.round(S.y-cy)-22,18,24).data].join()};
    const o={};for(const d of [0,1,2,3])o[d]=[0,1,3].map(f=>sp(d,f));G.S.P.light=1;return {dirs:new Set([0,1,2,3].map(d=>o[d][0])).size,steps:[0,1,2,3].map(d=>new Set(o[d]).size)}`);
  check('주인공: 네 방향이 다르고 걸음마다 손발이 바뀜', w.dirs === 4 && w.steps.every((n) => n === 3), JSON.stringify(w));
}

let fatal = null;
const t0 = Date.now();
const lane = async (i, jobs) => {
  const b = await browser(i);
  try { for (const job of jobs) await job(b); } catch (e) { fatal = fatal || e; } finally { await b.C.close(); }
  return b.C.errors;
};
{
  const check = checker('파일');
  const src = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  check('게임이 삽화 여섯 장의 이름을 모두 씀', NAMES.every((n) => src.includes(n)), NAMES.filter((n) => !src.includes(n)).join());
}
const JOBS = {
  'pc-short': (b) => introCase(b, 'PC · 짧은 길', DESK, 'go', 'pc'),
  'm-full': (b) => introCase(b, '폰 390 · 긴 길', PHONE, 'goFull', 'm-full'),
  'm-short': (b) => introCase(b, '폰 390 · 짧은 길', PHONE, 'go', 'm'),
  m360: (b) => introCase(b, '폰 360 · 짧은 길', { ...PHONE, width: 360, height: 740 }, 'go', 'm360'),
  m548: (b) => introCase(b, '폰 375×548 · 짧은 길', { ...PHONE, width: 375, height: 548 }, 'go', 'm548'),
  loading,
  'm-scenes': (b) => scenes(b, '폰 390 · 장면', PHONE, 'm'),
  'pc-scenes': (b) => scenes(b, 'PC · 장면', DESK, 'pc'),
  'm-pixels': (b) => pixels(b, '폰 390 · 도트', PHONE, 'm'),
  'pc-pixels': (b) => pixels(b, 'PC · 도트', DESK, 'pc'),
};
// 브라우저 다섯이 갈래를 두 개씩 나눠 맡는다
const LANES = [['pc-short', 'pc-pixels'], ['m-short', 'm-pixels'], ['m-full', 'm548'], ['m-scenes', 'm360'], ['pc-scenes', 'loading']]
  .map((l) => l.filter((k) => !ONLY || ONLY.includes(k))).filter((l) => l.length);
const errors = (await Promise.all(LANES.map((l, i) => lane(i, l.map((k) => JOBS[k]))))).flat();
checker('공통')('예외 없음', !errors.some((e) => e.startsWith('예외')), errors.slice(0, 3).join(' / '));

const bad = results.filter((x) => !x.ok);
if (missing.length) console.log(`이미지 누락 ${missing.length}장: ${missing.map((n) => `img/cg/${n}.webp`).join(', ')} (아직 도착하지 않은 파일. 이 그림을 기다리는 확인은 같이 실패한다)`);
if (fatal) console.log('중단: ' + fatal.message.split('\n').slice(0, 3).join(' | '));
console.log(`확인 ${results.length}개 가운데 통과 ${results.length - bad.length}, 실패 ${bad.length}, 이미지 누락 ${missing.length} (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
process.exit(fatal || (bad.length && !missing.length) ? 1 : missing.length ? 2 : 0);
