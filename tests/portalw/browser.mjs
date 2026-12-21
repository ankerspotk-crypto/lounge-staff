#!/usr/bin/env node
/* ============================================================================
   ⚡PORTALW1221 R1 予約の一覧の「送信中」の行の画面の通し試験と写真（本物の portal.html をヘッドレス Chrome で開く）
   ⭐tests/portalshuden/browser.mjs の土台をそのまま使う（開発の入口 #u=・GAS と Worker の fetch は偽の答え・外へは1本も出さない）。
   ・開発の入口では Worker を使わない（edgeActive_ が false）＝開いた後に edgeReady_ だけ「つながっている」に替えて、Worker の口（/portal/nenmatsu…）を偽の答えで返す。
     node tests/portalshuden/browser.mjs --html <portal.html> --side after|before --out <写真のフォルダ> [--shots] [--mut '[前,後]']
   ・画面は #u=<人>（開発の入口・LIFF を通らない）で開き、GAS 宛ての fetch を偽の答えで返す（tab=shuden／POST shudenSave）。
   ⛔外へは1本も出さない：GAS・Worker・LINE の SDK は Chrome の側で塞ぐ（Network.setBlockedURLs）。
   ・見るもの（after）：未登録（need:true）だけ札・target:false／古い GAS／断られた答えは何も出さない・押すと小さな画面（3つの選び方・時刻は選ぶだけ）・
     面談表の初期値を選んだ形で開く・選ばずに押すと送らない・送る形・登録で札が消えて「🚃 終電：◯◯［変える］」・変えられる・連打で1通・断り／通信エラーで画面は開いたまま。
   ・before＝前の版（今の本番）で同じ世界のホームを開き、tab=shuden を取りに行かないこと・写真（比べの前提）。
   ・--shots で スマホ（390×844・DPR3）・iPad 横（1180×820・DPR2）・iPad 縦（820×1180・DPR2）の写真を撮る。
============================================================================ */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const HTML = arg('html'), SIDE = arg('side', 'after'), OUT = arg('out');
const SHOTS = process.argv.includes('--shots');
const MUT = arg('mut', '');
if (!HTML || !OUT) { console.error('使い方: --html <portal.html> --side after|before --out <dir> [--shots] [--mut \'[前,後]\']'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SIZES = { phone: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, ipadL: { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true }, ipadP: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true } };

let pass = 0, fail = 0; const fails = [];
const ok = (c, label, detail) => { if (c) { pass++; console.log('  \x1b[32m✔\x1b[0m ' + label); } else { fail++; fails.push(label); console.log('  \x1b[31m✘ ' + label + '\x1b[0m' + (detail ? '\n      ' + String(detail).slice(0, 400) : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let htmlText = fs.readFileSync(HTML, 'utf8');
if (MUT) { const [a, b] = JSON.parse(MUT); if (htmlText.split(a).length !== 2) { console.error('壊す場所が1か所でない：' + a); process.exit(3); } htmlText = htmlText.replace(a, () => b); }
const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/portal.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(htmlText); return; }
  res.writeHead(404); res.end('');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'pw-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  const to = setTimeout(() => reject(new Error('Chrome が立ち上がりません')), 20000);
  chrome.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(to); resolve(m[1]); } });
});
setTimeout(() => { console.log('\x1b[31m⛔5分で終わらない＝止めました\x1b[0m'); try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) {} process.exit(3); }, 300000).unref();
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const waiting = new Map();
const pageErrors = [];
const evErrors = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text).slice(0, 300)); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify(Object.assign({ id, method, params }, sessionId ? { sessionId } : {}))); });


function mockSource() {
  return `(function(){
    window.__calls = [];
    window.__y = null;
    window.alert = function(){};
    function resp(o, st){ return new Response(JSON.stringify(o), { status: st || 200, headers: { 'content-type': 'application/json' } }); }
    window.fetch = function(input, init){
      var u = String(input && input.url || input);
      if (u.indexOf('script.google.com') >= 0) {
        var q = new URL(u).searchParams; window.__calls.push('GAS ' + (q.get('tab') || (init && init.method) || ''));
        if (q.get('tab') === 'yoyaku') return Promise.resolve(resp(window.__y));
        return Promise.resolve(resp({ ok: false, error: 'テストの世界では読まない' }));
      }
      window.__calls.push('OTHER ' + u.slice(0, 80));
      return Promise.reject(new TypeError('blocked in test'));
    };
    try { navigator.sendBeacon = function(){ return true; }; } catch (e) {}
  })();`;
}
async function openPage(size) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
  await s('Network.setBlockedURLs', { urls: ['*script.google.com*', '*portal-edge*', '*workers.dev*', '*line-scdn.net*', '*line.me*', '*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await s('Emulation.setDeviceMetricsOverride', SIZES[size]);
  await s('Page.addScriptToEvaluateOnNewDocument', { source: mockSource() });
  await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/portal.html?v=' + Date.now() + '#u=TESTCAST' });
  await sleep(1800);
  const ev = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) { evErrors.push(String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text)); return undefined; } return r.result.value; };
  const shot = async (name) => { const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const p = path.join(OUT, name + '.png'); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
  const close = async () => { try { await cdp('Target.closeTarget', { targetId }); } catch (e) {} };
  return { ev, shot, close, s };
}
const D = '2026-12-23';
const R = (o) => Object.assign({ rowIdx: 0, date: D, time: '21:00', customer: '', memberId: '', pax: 2, table: '', tantouCast: 'テスト花子', status: '確定', yoyakuCast: '', dohanCast: '', checkTime: '', youbou: '', regBy: 'テスト花子', subCustomers: [], aggMode: 'merge' }, o);
const Y = { ok: true, name: 'テスト花子', date: D, casts: ['テスト花子', '架空あや'], memberFeeMap: {}, myWants: [], reservations: [
  R({ rowIdx: 12, time: '20:00', customer: '架空客一', table: '2Fボックス1' }),
  R({ rowIdx: 13, time: '20:30', customer: '架空客二', pax: 3, pending: 'edit', pendingCid: 'pwedit0001' }),
  R({ rowIdx: 0, time: '21:00', customer: '架空客三（とても長いお名前の方）', pax: 4, pending: 'add', pendingCid: 'pwadd00001' }),
  // 12/21 qa①：書き戻しが失敗した予約（取り消しの失敗＝行は残る・追加の失敗＝押せない行）
  R({ rowIdx: 14, time: '21:30', customer: '架空客四', pax: 2, wbFailed: 'cancel', wbFailedCid: 'pwcanc0001' }),
  R({ rowIdx: 0, time: '22:00', customer: '架空客五（とても長いお名前の方です）', pax: 5, pending: 'failed', wbFailed: 'add', pendingCid: 'pwfail0001' }),
] };
const open = (sd) => `(function(){ try { dismissOpening(); var op = document.getElementById('opening'); if (op) op.style.display = 'none'; } catch (e) {}
  window.__y = ${JSON.stringify(sd)};
  isAdmin = false; staffRole = 'キャスト'; onLeave = false; ghost = false; adminViewAs = ''; staffName = 'テスト花子';
  portalData = { name: 'テスト花子', seats: [], reservations: [], vacancy: null };
  yoyakuDate = new Date('${D}T12:00:00+09:00'); yoyakuSubTab = 'list'; window.__calls = []; switchTab('yoyaku'); return 1; })()`;
const ST = `(function(){ var t = document.getElementById('content') || document.body; var badges = document.querySelectorAll('.yc-pending');
  var fb = document.querySelectorAll('.yc-failed'), over = 0;
  Array.prototype.forEach.call(fb, function(b){ var c = b.closest('.yoyaku-card'); if (c && b.getBoundingClientRect().right > c.getBoundingClientRect().right + 0.5) over++; });
  return { text: t.innerText, badges: badges.length, failed: fb.length, failedNotes: document.querySelectorAll('.yc-failed-note').length, over: over, nums: Array.prototype.map.call(document.querySelectorAll('.yoyaku-stat .num'), function(n){ return n.textContent; }).join(','), calls: window.__calls.slice() }; })()`;

try {
  console.log('\n■ 予約の一覧（' + SIDE + '・' + path.basename(HTML) + '）');
  const P = await openPage('phone');
  await P.ev(open(Y)); await sleep(900);
  const st = await P.ev(ST);
  ok(/架空客一/.test(st.text) && /架空客二/.test(st.text) && /架空客三/.test(st.text), '3行とも出る', st.text.slice(0, 300));
  if (SIDE === 'after') {
    ok(st.badges === 2, '送信中の札が2つ（追加・変更の行）', String(st.badges));
    const click = await P.ev(`(function(){ var n = 0; Array.prototype.forEach.call(document.querySelectorAll('.yc-pending'), function(b){ var row = b.closest('[onclick]'); if (row) n++; }); return n; })()`);
    ok(click === 0, '送信中の行は押せない（開かない）', String(click));
    ok(st.failed === 1 && /お店に届きませんでした/.test(st.text), '入らなかった追加に赤い札が1つ', String(st.failed));
    const fclick = await P.ev(`(function(){ var n = 0; Array.prototype.forEach.call(document.querySelectorAll('.yc-failed'), function(b){ if (b.closest('[onclick]')) n++; }); return n; })()`);
    ok(fclick === 0, '入らなかった追加の行は押せない', String(fclick));
    ok(st.failedNotes === 2 && /さっきの取り消しはお店の予約表に入りませんでした/.test(st.text), '失敗の一言が2つ（取り消し・追加）', String(st.failedNotes));
    ok(st.over === 0, '赤い札がカードからはみ出さない（長いお名前でも）', String(st.over));
    ok(st.nums === '4,11', '予約の数と人数は入らなかった追加を数えない（4件・11名）', st.nums);
  } else if (SIDE === 'prev') {
    ok(true, '直す前の R1 の版（比べの写真だけ）');
  } else {
    ok(st.badges === 0, '前の版：送信中の札は無い（比べの前提）', String(st.badges));
  }
  if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(open(Y)); await sleep(900); await P.shot(SIDE + '_yoyaku_list_' + sz); if (sz === 'phone') { await P.ev('window.scrollTo(0, document.body.scrollHeight); 1'); await sleep(300); await P.shot(SIDE + '_yoyaku_list_phone_bottom'); } }
  ok(pageErrors.length === 0, '画面の例外なし', pageErrors.join('\n'));
  ok(evErrors.length === 0, '試験の式の例外なし', evErrors.join('\n'));
} finally {
  try { ws.close(); } catch (e) {}
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) {}
  server.close();
}
console.log('\n合計: ' + pass + ' 合格 / ' + fail + ' 失敗');
if (fail) { fails.forEach((f) => console.log('  ✘ ' + f)); }
process.exit(fail ? 1 : 0);
