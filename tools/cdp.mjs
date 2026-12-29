// 헤드리스 크롬을 띄워 페이지를 조작하는 작은 도우미(정적 서버 포함). playtest.mjs 와 cgtest.mjs 가 쓴다.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, statSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// 평소 쓰는 Chrome과 섞이지 않게 검사용 Chrome을 따로 쓴다.
const CHROME = process.env.CHROME_PATH;
if (!CHROME) throw new Error('CHROME_PATH에 검사용 Chrome 실행 파일 경로를 넣어 주세요.');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function open(root, { port = 5642, dbg = 9379 } = {}) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(root, rel);
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));
  const profile = mkdtempSync(path.join(os.tmpdir(), 'r13-cdp-'));
  const chrome = spawn(CHROME, [`--remote-debugging-port=${dbg}`, `--user-data-dir=${profile}`, '--headless=new', '--use-mock-keychain', '--password-store=basic', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 60 && !page; i += 1) {
    try { page = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
  }
  if (!page) throw new Error('chrome did not start');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done) => { ws.onopen = done; });
  let seq = 0;
  const waiting = new Map();
  const errors = [];
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); return; }
    if (msg.method === 'Runtime.exceptionThrown') errors.push('예외: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text).split('\n')[0]);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push('콘솔: ' + msg.params.args.map((a) => a.value ?? a.description).join(' '));
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error' && !/favicon/.test((msg.params.entry.url || '') + ' ' + msg.params.entry.text)) errors.push('로그: ' + msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
  };
  const send = (method, params = {}) => new Promise((done) => { seq += 1; waiting.set(seq, done); ws.send(JSON.stringify({ id: seq, method, params })); });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  const ev = async (code) => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>JSON.stringify((await (async()=>{${code}})()) ?? null))()`, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error('page: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    return JSON.parse(r.result.result.value);
  };
  const go = async (rel, metrics) => {
    await send('Emulation.setDeviceMetricsOverride', metrics);
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!metrics.mobile, maxTouchPoints: metrics.mobile ? 5 : 0 });
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/${rel}` });
    await sleep(1500);
    await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>1)', awaitPromise: true });
  };
  const shot = async (file, opts = {}) => {
    const { result } = await send('Page.captureScreenshot', { format: 'png', ...opts });
    writeFileSync(file, Buffer.from(result.data, 'base64'));
  };
  const close = async () => {
    ws.close(); chrome.kill(); server.close(); await sleep(300);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* 크롬이 아직 쥐고 있으면 둔다 */ }
  };
  return { send, ev, go, shot, close, errors, base: `http://127.0.0.1:${port}/` };
}
