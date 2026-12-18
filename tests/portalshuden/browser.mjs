#!/usr/bin/env node
/* ============================================================================
   🚃 終電の登録（2026-12-19 ボス号令）の画面の通し試験（本物の portal.html をヘッドレス Chrome で開く）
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

const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'shuden-chrome-'));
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
    window.__calls = []; window.__posts = []; window.__alerts = [];
    window.__mode = 'ok'; window.__delay = 0;
    window.__sd = { ok: true, shuden: 1, target: true, need: true, value: '', kind: '', time: '', times: ['22:30','22:45','23:00','23:15','23:30','23:45','0:00','0:15','0:30','0:45','1:00'], initial: null };
    window.alert = function(m){ window.__alerts.push(String(m)); };
    function resp(o){ return new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } }); }
    window.fetch = function(input, init){
      var u = String(input && input.url || input);
      if (u.indexOf('script.google.com') >= 0) {
        var method = String((init && init.method) || 'GET').toUpperCase();
        if (method === 'POST') {
          var b = {}; try { b = JSON.parse(init.body); } catch (e) {}
          window.__posts.push(b); window.__calls.push('POST ' + b.action);
          var mode = window.__mode;
          return new Promise(function(res, rej){ setTimeout(function(){
            if (mode === 'net') return rej(new TypeError('Failed to fetch'));
            if (mode === 'err') return res(resp({ ok: false, error: 'time', message: '終電の時刻を選んでください。' }));
            var v = b.choice === 'time' ? b.time + 'まで' : b.choice === 'okuri' ? '送りで閉店まで残れる' : '終電は使わない';
            return res(resp({ ok: true, shuden: 1, target: true, need: false, value: v, kind: b.choice, time: b.choice === 'time' ? b.time : '', times: window.__sd.times, saved: true }));
          }, window.__delay); });
        }
        var q = new URL(u).searchParams;
        window.__calls.push('GET ' + (q.get('tab') || '(なし)') + (q.get('viewAs') ? '+viewAs' : ''));
        if (q.get('action') === 'portal' && q.get('tab') === 'shuden') return Promise.resolve(resp(window.__sd));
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
// ホームを開く（ホームの答えは読まない世界＝画面の変数に直接入れる）。sd＝tab=shuden の偽の答え
const home = (role, sd, o = {}) => `(function(){ try { dismissOpening(); var op = document.getElementById('opening'); if (op) op.style.display = 'none'; } catch (e) {}
  if (${JSON.stringify(sd)} !== null) window.__sd = ${JSON.stringify(sd)};
  try { _sd = null; _sdReq = null; shudenClose_(); } catch (e) {}
  isAdmin = ${o.admin ? 'true' : 'false'}; staffRole = ${JSON.stringify(role)}; onLeave = false; ghost = false; adminViewAs = ${JSON.stringify(o.viewAs || '')};
  portalData = { name: 'テスト花子', seats: [], reservations: [], vacancy: null, kuroOnly: ${o.kuro ? 'true' : 'false'} }; staffName = 'テスト花子'; window.__calls = []; window.__posts = []; switchTab('home'); return 1; })()`;
const ST = `(function(){ var c = document.getElementById('home-shuden'); var sh = document.getElementById('sd-sheet'); var sel = document.getElementById('sd-time');
  return { slot: !!c, text: c ? c.innerText.trim() : null, sheet: sh ? sh.innerText : null, sel: sel ? sel.value : null, opts: sel ? Array.prototype.map.call(sel.options, function(o){ return o.value; }) : [],
    on: sh ? Array.prototype.filter.call(sh.querySelectorAll('button'), function(b){ return /^● /.test(b.innerText.trim()); }).map(function(b){ return b.innerText.trim(); }) : [],
    posts: window.__posts.slice(), calls: window.__calls.slice() }; })()`;
// 小さな画面が開いていればその中のボタン・閉じていればホームの札のボタン
const btn = (label) => `(function(){ var root = document.getElementById('sd-sheet') || document.getElementById('home-shuden'); if (!root) return 'noroot';
  var b = Array.prototype.filter.call(root.querySelectorAll('button'), function(b){ return b.innerText.trim().indexOf(${JSON.stringify(label)}) >= 0; })[0]; if (!b) return 'nobtn'; b.click(); return 'ok'; })()`;
const NEED = { ok: true, shuden: 1, target: true, need: true, value: '', kind: '', time: '', times: ['22:30','22:45','23:00','23:15','23:30','23:45','0:00','0:15','0:30','0:45','1:00'], initial: null };
const withInit = (k, tm) => Object.assign({}, NEED, { initial: { kind: k, time: tm || '', text: k === 'time' ? tm + 'まで' : '', from: '面談表' } });
const DONE = Object.assign({}, NEED, { need: false, value: '23:30まで', kind: 'time', time: '23:30' });

try {
  console.log('\n■ 画面の通し試験（' + SIDE + '・' + path.basename(HTML) + (MUT ? '・壊し' : '') + '）');
  const P = await openPage('phone');
  if (SIDE === 'before') {
    await P.ev(home('キャスト', NEED)); await sleep(500);
    const st = await P.ev(ST);
    ok(st && !st.slot && st.calls.indexOf('GET shuden') < 0, '前の版：札の場所は無く tab=shuden を取りに行かない（比べの前提）', JSON.stringify(st));
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(home('キャスト', NEED)); await sleep(600); await P.shot('before_home_' + sz); }
  } else {
    await P.ev(home('キャスト', NEED)); await sleep(500);
    let st = await P.ev(ST);
    ok(st.slot && /🚃 終電を登録してください/.test(st.text) && /駅名・住所は聞きません/.test(st.text) && st.calls.filter((c) => c === 'GET shuden').length === 1, '未登録＝ホームに札（1回だけ取りに行く）', JSON.stringify(st));
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(home('キャスト', NEED)); await sleep(600); await P.shot('after_home_need_' + sz); }
    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
    for (const [sd, label] of [[Object.assign({}, NEED, { target: false }), 'target:false（派遣・黒服・管理者・休職・代理閲覧）'], [{ ok: false, error: 'テストの世界では読まない' }, '古い GAS（tab=shuden を知らない）'], [{ ok: false, error: 'seiyaku' }, '断られた答え']]) {
      await P.ev(home('キャスト', sd)); await sleep(400); st = await P.ev(ST);
      ok(st.slot && st.text === '', label + '＝何も出さない', JSON.stringify(st));
    }
    await P.ev(home('キャスト', DONE)); await sleep(400); st = await P.ev(ST);
    ok(/🚃 終電：23:30まで/.test(st.text) && /変える/.test(st.text) && !/登録してください/.test(st.text), '登録済み＝札ではなく小さく「🚃 終電：23:30まで［変える］」', JSON.stringify(st));
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(home('キャスト', DONE)); await sleep(600); await P.shot('after_home_done_' + sz); }
    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
    // 札を押す → 小さな画面
    await P.ev(home('キャスト', NEED)); await sleep(400); await P.ev(btn('登録する')); await sleep(100); st = await P.ev(ST);
    ok(st.sheet && /終電の時刻/.test(st.sheet) && /送りで閉店まで残れる/.test(st.sheet) && /終電は使わない/.test(st.sheet) && /車・徒歩など/.test(st.sheet) && st.on.length === 0 && !/ボス/.test(st.sheet), '押すと小さな画面：3つの選び方（何も選んでいない）・「ボス」の文字なし', JSON.stringify(st));
    ok(!/<input/.test(await P.ev("document.getElementById('sd-sheet').innerHTML")), '手で打つ欄が無い（時刻は選ぶだけ・駅名・住所の欄なし）');
    await P.ev(btn('登録する')); await sleep(100); st = await P.ev(ST);
    ok(st.posts.length === 0 && /どれかを選んでください/.test(st.sheet), '選ばずに［登録する］＝送らない・「どれかを選んでください」', JSON.stringify(st));
    await P.ev(btn('終電の時刻')); await sleep(80); st = await P.ev(ST);
    ok(JSON.stringify(st.opts) === JSON.stringify(['', '22:30','22:45','23:00','23:15','23:30','23:45','0:00','0:15','0:30','0:45','1:00']) && st.sel === '', '［終電の時刻］を選ぶと時刻のピッカー（サーバの times・はじめは「時刻を選ぶ」）', JSON.stringify(st));
    await P.ev(btn('登録する')); await sleep(80); st = await P.ev(ST);
    ok(st.posts.length === 0 && /時刻を選んでください/.test(st.sheet), '時刻を選ばずに［登録する］＝送らない', JSON.stringify(st));
    if (SHOTS) await P.shot('after_sheet_phone');
    await P.ev("shudenTimeIn_('23:30'); 1"); await sleep(50);
    await P.ev("window.__delay = 400; 1"); for (let i = 0; i < 4; i++) { await P.ev(btn('登録')); await P.ev('shudenSend_(); 1'); } await sleep(60); st = await P.ev(ST);
    ok(/登録しています/.test(st.sheet || ''), '送っている間は「登録しています…」', JSON.stringify(st));
    await sleep(600); st = await P.ev(ST);
    const p0 = Object.assign({}, st.posts[0] || {}); delete p0.pa;   // pa＝gasFetch が付ける本人確認の印（どの POST も同じ）
    ok(st.posts.length === 1 && JSON.stringify(p0) === JSON.stringify({ action: 'shudenSave', userId: 'TESTCAST', choice: 'time', time: '23:30' }), '連打しても送るのは1通・送る形 { action:shudenSave, choice:time, time:23:30 }（駅名・住所は送らない）', JSON.stringify(st.posts));
    ok(st.sheet === null && /🚃 終電：23:30まで/.test(st.text) && !/登録してください/.test(st.text), '登録すると画面が閉じて札が消え「🚃 終電：23:30まで」', JSON.stringify(st));
    // 変える
    await P.ev("window.__posts = []; window.__delay = 0; 1"); await P.ev(btn('変える')); await sleep(80); st = await P.ev(ST);
    ok(st.sheet && st.on.length === 1 && /終電の時刻/.test(st.on[0]) && st.sel === '23:30', '［変える］＝今の値（23:30）を選んだ形で開く', JSON.stringify(st));
    await P.ev(btn('送りで閉店まで残れる')); await P.ev(btn('登録する')); await sleep(150); st = await P.ev(ST);
    ok(st.posts.length === 1 && st.posts[0].choice === 'okuri' && st.posts[0].time === '' && /送りで閉店まで残れる/.test(st.text), '送りで閉店まで残れる に変えられる', JSON.stringify(st));
    await P.ev("window.__posts = []; 1"); await P.ev(btn('変える')); await sleep(60); await P.ev(btn('終電は使わない')); await P.ev(btn('登録する')); await sleep(150); st = await P.ev(ST);
    ok(st.posts.length === 1 && st.posts[0].choice === 'none' && /終電は使わない/.test(st.text), '終電は使わない に変えられる', JSON.stringify(st));
    // 面談表の初期値
    await P.ev(home('キャスト', withInit('time', '23:00'))); await sleep(400); await P.ev(btn('登録する')); await sleep(80); st = await P.ev(ST);
    ok(/面談のときの答えを入れてあります/.test(st.sheet) && st.sel === '23:00' && st.on.length === 1, '面談表の初期値（23:00）を選んだ形で開く・そう書く', JSON.stringify(st));
    if (SHOTS) await P.shot('after_sheet_initial_phone');
    await P.ev(home('キャスト', withInit('okuri'))); await sleep(400); await P.ev(btn('登録する')); await sleep(80); st = await P.ev(ST);
    ok(st.on.length === 1 && /送りで閉店まで残れる/.test(st.on[0]), '面談表の初期値（送りで残れる）を選んだ形で開く', JSON.stringify(st));
    // 断り・通信エラー＝開いたまま・押し直せる
    await P.ev(home('キャスト', NEED)); await sleep(400); await P.ev(btn('登録する')); await P.ev(btn('終電は使わない'));
    await P.ev("window.__mode = 'err'; 1"); await P.ev(btn('登録する')); await sleep(150); st = await P.ev(ST);
    ok(st.sheet && /終電の時刻を選んでください。/.test(st.sheet) && /登録する/.test(st.sheet) && /登録してください/.test(st.text), 'サーバの断り＝画面は開いたまま理由を出す・札は残る', JSON.stringify(st));
    await P.ev("window.__mode = 'net'; 1"); await P.ev(btn('登録する')); await sleep(150); st = await P.ev(ST);
    ok(st.sheet && /通信できませんでした/.test(st.sheet), '通信エラー＝開いたまま「通信できませんでした」・押し直せる', JSON.stringify(st));
    await P.ev("window.__mode = 'ok'; 1"); await P.ev(btn('閉じる')); await sleep(60); st = await P.ev(ST);
    ok(st.sheet === null && /登録してください/.test(st.text), '［閉じる］＝閉じるだけ（札は残る・ほかの画面は止めない）', JSON.stringify(st));
    await P.ev(btn('登録する')); await sleep(60); await P.ev("document.getElementById('sd-sheet').click(); 1"); await sleep(60); st = await P.ev(ST);
    ok(st.sheet === null, '画面の外（暗い所）を押す＝閉じる');
    // 黒服のホーム・管理者のホームには場所が無い
    await P.ev(home('黒服社員', NEED, { kuro: true })); await sleep(400); st = await P.ev(ST);
    ok(!st.slot && st.calls.indexOf('GET shuden') < 0, '黒服のホーム＝札の場所も無く取りに行かない（サーバも target:false）', JSON.stringify(st));
    await P.ev(home('管理者', NEED, { admin: true })); await sleep(400); st = await P.ev(ST);
    ok(!st.slot && st.calls.indexOf('GET shuden') < 0, '管理者のホーム（キャスト未選択）＝札の場所も無く取りに行かない', JSON.stringify(st));
    if (SHOTS) for (const sz of ['ipadL', 'ipadP']) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(home('キャスト', withInit('time', '23:00'))); await sleep(500); await P.ev(btn('登録する')); await sleep(150); await P.shot('after_sheet_' + sz); await P.ev('shudenClose_(); 1'); }
  }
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
