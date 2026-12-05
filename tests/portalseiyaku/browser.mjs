#!/usr/bin/env node
/* ============================================================================
   📜 誓約書の同意（2026-12-05）の画面の通し試験（本物の portal.html をヘッドレス Chrome で開く）
     node tests/portalseiyaku/browser.mjs --html <portal.html> --out <写真のフォルダ> [--before <前の版の portal.html>] [--shots]
       --lib <lounge-ops の tests/seiyaku/lib.js>（既定 /Users/apple/cloud/lounge-ops/tests/seiyaku/lib.js）
   ⭐GAS の答えは作らない：lounge-ops の試験の土台（本番 @1124 の .js ＋当て物を vm で走らせ、偽のシートで動く GAS）に、この試験の中で本当に送る。
     出す・受け付けるは店舗管理者の口（adminConsoleApi）を同じ世界で呼ぶ。⛔本物のシート・LINE・本番の GAS／Worker には1本も出さない（Chrome の側でも塞ぐ）。
   ・見るもの：出した人＝全面の誓約書（ほかの画面・POST は断られる）→ 全部チェック＋本名で同意 → 開ける／端末の覚えで開いてもすり抜けない／
     同意しない → 確かめ → 申し出 → 最後の確かめ → 申し出た画面（開けないまま）→ 本人の取り下げ → 再度の申し出 → 受付後の画面／控え／出していない人は今までどおり。
   ・--shots で iPad 横（1180×820・DPR2）・iPad 縦（820×1180・DPR2）・スマホ（390×844・DPR3）の写真。--before で前の版のホームも同じ大きさで撮る（見比べ用）。
============================================================================ */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const HTML = arg('html'), OUT = arg('out'), BEFORE_HTML = arg('before');
const SHOTS = process.argv.includes('--shots');
const LIB = arg('lib', '/Users/apple/cloud/lounge-ops/tests/seiyaku/lib.js');
if (!HTML || !OUT) { console.error('使い方: --html <portal.html> --out <dir> [--before <portal.html>] [--shots]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const L = createRequire(import.meta.url)(LIB);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SIZES = { ipadL: { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true }, ipadP: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true }, phone: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true } };

let pass = 0, fail = 0; const fails = [];
const ok = (c, label, detail) => { if (c) { pass++; console.log('  \x1b[32m✔\x1b[0m ' + label); } else { fail++; fails.push(label); console.log('  \x1b[31m✘ ' + label + '\x1b[0m' + (detail ? '\n      ' + String(detail).slice(0, 400) : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── 偽の GAS（試験の世界）。B を入れ替えると別の世界 ── */
let B = null, DELAY = 0;
const pages = { '/portal.html': fs.readFileSync(HTML) };
if (BEFORE_HTML) pages['/before.html'] = fs.readFileSync(BEFORE_HTML);
const gasLog = [];
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (pages[u.pathname]) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(pages[u.pathname]); return; }
  if (u.pathname === '/gas') {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      let out;
      if (req.method === 'POST') { let b = {}; try { b = JSON.parse(body); } catch (e) {} gasLog.push('POST ' + b.action); out = L.post(B, b); }
      else { const p = Object.fromEntries(u.searchParams.entries()); gasLog.push('GET ' + (p.tab || '')); out = L.doget(B, p); }
      setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); }, DELAY);
    });
    return;
  }
  res.writeHead(404); res.end('');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'seiyaku-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
const wsUrl = await new Promise((resolve, reject) => {
  let buf = ''; const to = setTimeout(() => reject(new Error('Chrome が立ち上がりません')), 20000);
  chrome.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(to); resolve(m[1]); } });
});
setTimeout(() => { console.log('\x1b[31m⛔6分で終わらない＝止めました\x1b[0m'); try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) {} process.exit(3); }, 360000).unref();
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const waiting = new Map(); const pageErrors = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text).slice(0, 300)); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify(Object.assign({ id, method, params }, sessionId ? { sessionId } : {}))); });

// GAS 宛ての fetch を同じオリジンの /gas（試験の世界）へ回す。それ以外は外へ出さない
const MOCK = `(function(){
  var raw = window.fetch.bind(window); window.__calls = [];
  window.confirm = function(){ window.__calls.push('CONFIRM'); return true; };
  window.fetch = function(input, init){
    var u = String(input && input.url || input);
    if (u.indexOf('action=portalMaintenance') >= 0) return Promise.resolve(new Response('{"on":false}', { status: 200, headers: { 'content-type': 'application/json' } }));
    if (u.indexOf('script.google.com') >= 0) {
      var i = u.indexOf('?'); var m = String((init && init.method) || 'GET').toUpperCase();
      window.__calls.push(m + ' ' + (m === 'POST' ? (function(){ try { return JSON.parse(init.body).action; } catch (e) { return '?'; } })() : (new URLSearchParams(u.slice(i + 1)).get('tab') || '')));
      return raw('/gas' + (i >= 0 ? u.slice(i) : ''), { method: m, body: init && init.body });
    }
    window.__calls.push('OTHER ' + u.slice(0, 60));
    return Promise.reject(new TypeError('blocked in test'));
  };
  try { navigator.sendBeacon = function(){ return true; }; } catch (e) {}
})();`;
const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
const s = (m, p) => cdp(m, p, sessionId);
await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
await s('Network.setBlockedURLs', { urls: ['*script.google.com*', '*portal-edge*', '*workers.dev*', '*line-scdn.net*', '*line.me*', '*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
await s('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
const ev = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };
const size = (k) => s('Emulation.setDeviceMetricsOverride', SIZES[k]);
// 開く（開発の入口 #u=。読み終えてからもう一度 loadPortal＝本番の LIFF の道と同じ順）
const open = async (who, page = '/portal.html', wait = 2200) => { await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + page + '?v=' + Date.now() + '#u=' + who }); await sleep(1000); await ev('loadPortal(); 1'); await sleep(wait); };
const shotN = async (name) => { const r = await s('Page.captureScreenshot', { format: 'png' }); const p = path.join(OUT, name + '.png'); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
const shotAll = async (name, prep) => { if (!SHOTS) return; for (const k of Object.keys(SIZES)) { await size(k); if (prep) await prep(); await sleep(350); await shotN(name + '_' + k); } await size('phone'); };
const ST = `(function(){
  var o = document.getElementById('portalSeiyakuOverlay'), c = document.getElementById('content');
  var keys = []; for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
  var vis = !!(o && o.offsetParent !== null || (o && getComputedStyle(o).position === 'fixed' && o.getBoundingClientRect().width > 0));
  var cover = vis ? (function(){ var r = o.getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1; })() : false;
  var top = document.elementFromPoint(innerWidth / 2, innerHeight / 2); var onTop = !!(o && top && o.contains(top));
  return { ov: vis, cover: cover, onTop: onTop, step: (typeof _sy !== 'undefined') ? _sy.step : null, text: o ? o.innerText : '', content: c ? c.innerText.slice(0, 400) : '',
    flag: localStorage.getItem('portalSeiyaku:v1'), home: keys.filter(function(k){ return k.indexOf('portalHome:') === 0; }), calls: window.__calls.slice(),
    agree: (document.getElementById('sy-agree') || {}).disabled, next: (document.getElementById('sy-decl-next') || {}).disabled, tab: currentTab, pd: !!portalData };
})()`;
const st = () => ev(ST);
const type = (id, v) => ev(`(function(){ var e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
const click = (id) => ev(`(function(){ var e = document.getElementById(${JSON.stringify(id)}); if (!e) return 'none'; e.click(); return 'ok'; })()`);
const lastLog = () => { const r = L.logRows(B); return r[r.length - 1] || []; };
const NO_BOSS = (t) => !/ボス/.test(t);

try {
  /* ── ① 出していない人：今までどおり（＋ホームの下に控えの入口） ── */
  console.log('\n■ ① 出していない人は今までどおり');
  B = L.build(L.AFTER);
  await size('phone'); await open('CAST');
  let x = await st();
  ok(!x.ov && x.pd && x.tab === 'home' && !x.flag, 'CAST（出していない）：誓約書は出ず、ホームが出る', JSON.stringify(x).slice(0, 300));
  ok(x.home.length === 1, 'ホームの覚え（3日）が書かれる（前と同じ）', JSON.stringify(x.home));
  const homeSnap = await ev("JSON.stringify(Object.keys(localStorage).filter(function(k){ return k.indexOf('portalHome:') === 0; }).map(function(k){ return [k, localStorage.getItem(k)]; }))");
  ok(await ev("!!document.getElementById('sy-copies-link')"), 'ホームの下に「📜 同意した誓約書」の入口');
  await click('sy-copies-link'); await sleep(700); x = await st();
  ok(x.ov && x.step === 'copies' && /まだありません/.test(x.text), '入口を押す＝控えの画面（まだありません）', x.text.slice(0, 200));
  await click('sy-copies-close'); await sleep(200); x = await st();
  ok(!x.ov && x.tab === 'home', '閉じるとホームに戻る');
  await shotAll('after_home_nogate', () => open('CAST'));
  if (BEFORE_HTML && SHOTS) await shotAll('before_home_nogate', () => open('CAST', '/before.html'));

  /* ── ② 出す → 端末の覚えで開いても、ホームは誓約書に替わる → 他の画面・POST は断られる ── */
  console.log('\n■ ② 出した人＝全面の誓約書（覚えのすり抜けなし）');
  const id1 = L.issue(B, 'CAST', { deadline: '2026-12-10' }).id;
  await open('CAST'); x = await st();
  ok(x.ov && x.cover && x.onTop && x.step === 'read', '覚えのある端末で開いても、全面に誓約書（画面のいちばん上）', JSON.stringify({ ov: x.ov, cover: x.cover, onTop: x.onTop, step: x.step }));
  ok(x.home.length === 0 && !!x.flag, 'ホームの覚えは消え、印（portalSeiyaku:v1）が立つ', JSON.stringify(x.home) + ' ' + x.flag);
  ok(/テストの誓約書/.test(x.text) && /第2条/.test(x.text) && /業務に復帰することはできません/.test(x.text) && /回答期限：12月10日/.test(x.text), '全文・注意書き・回答期限が出る', x.text.slice(0, 300));
  ok(NO_BOSS(x.text), '「ボス」という文字が無い');
  ok(x.agree === true, '最初は「同意する」が押せない');
  const post1 = await ev("fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: 'markNoticeRead', userId: userId, noticeId: 'N3' }) }).then(function(r){ return r.json(); })");
  ok(post1 && post1.error === 'seiyaku', 'ほかの画面の POST（お知らせ既読）は断られる', JSON.stringify(post1).slice(0, 120));
  await ev("switchTab('shift'); 1"); await sleep(600); x = await st();
  ok(x.ov && x.onTop, 'シフトの画面を呼んでも、誓約書が上に出たまま');
  await ev('syHide_(); 1'); await ev("fetch(GAS_URL, { method: 'POST', body: JSON.stringify({ action: 'submitShift', userId: userId }) }).then(function(r){ return r.json(); })"); await sleep(500); x = await st();
  ok(x.ov && x.onTop && x.step === 'read', '誓約書が消えていても、ほかの画面の POST が断られたら全面に出し直す（fetch の包み）');
  await shotAll('after_gate_read', async () => { await open('CAST'); });
  if (SHOTS) { await ev("document.getElementById('sy-agree').scrollIntoView(); 1"); await sleep(200); await shotN('after_gate_read_bottom_phone'); }
  // 覚えから先に描かない（印あり）：前のホームの覚えが（何かの拍子に）残っていても、答えを遅らせた途中の画面にホームが出ないこと
  await ev('(function(){ ' + JSON.stringify(JSON.parse(homeSnap)) + '.forEach(function(kv){ var o = JSON.parse(kv[1]); o.t = Date.now(); localStorage.setItem(kv[0], JSON.stringify(o)); }); return 1; })()');
  DELAY = 1500;
  await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/portal.html?v=' + Date.now() + '#u=CAST' }); await sleep(900); await ev('loadPortal(); 1'); await sleep(500);
  x = await st();
  ok(!/次の出勤|メニュー/.test(x.content) && !x.pd, '印がある間は、答えが来る前に覚えのホームを描かない', x.content.slice(0, 120));
  await sleep(2400); x = await st();
  ok(x.ov && x.step === 'read', '答えが来たら誓約書');
  DELAY = 0;

  /* ── ③ 同意 ── */
  console.log('\n■ ③ 同意する');
  await open('CAST');
  await ev("Array.prototype.forEach.call(document.querySelectorAll('.sy-ck'), function(c, i){ if (i < 3) c.click(); }); 1");
  await type('sy-sei', '山田'); await type('sy-mei', '花子'); x = await st();
  ok(x.agree === true, '3つだけチェック＋本名＝まだ押せない');
  await ev("document.querySelectorAll('.sy-ck')[3].click(); 1"); await type('sy-mei', '1'); x = await st();
  ok(x.agree === true, '名が数字だけ＝押せない');
  await type('sy-mei', ''); x = await st();
  ok(x.agree === true, '名が空＝押せない');
  await type('sy-mei', '花子'); x = await st();
  ok(x.agree === false, '全部チェック＋姓と名＝押せる');
  // 入力の途中に別の答え（断り）が届いても、チェック・入力は消えない
  await ev("fetch(GAS_URL + '?action=portal&tab=homerest&userId=' + userId).then(function(r){ return r.json(); })"); await sleep(300);
  ok(await ev("document.querySelectorAll('.sy-ck:checked').length === 4 && document.getElementById('sy-sei').value === '山田'"), '途中で別の断りが届いても、チェックと入力はそのまま');
  if (SHOTS) for (const k of Object.keys(SIZES)) { await size(k); await sleep(300); await shotN('after_gate_filled_' + k); }
  await size('phone');
  const n0 = L.logRows(B).length;
  await click('sy-agree'); await sleep(900); x = await st();
  ok(x.step === 'done' && /同意を受け付けました/.test(x.text) && !x.flag, '同意した＝受け付けた画面・印が下りる', x.text.slice(0, 120));
  const lr = lastLog();
  ok(L.logRows(B).length === n0 + 1 && lr[1] === "'同意" && lr[11] === "'山田　花子" && /HeadlessChrome|Mozilla/.test(lr[14]), '台帳に同意・本名・端末が1行', JSON.stringify(lr).slice(0, 300));
  await shotAll('after_consent_done', null);
  await click('sy-done'); await sleep(1500); x = await st();
  ok(!x.ov && x.pd && x.tab === 'home', '「ポータルを開く」でホームが開く', JSON.stringify({ ov: x.ov, pd: x.pd, tab: x.tab }));
  await click('sy-copies-link'); await sleep(700); x = await st();
  ok(x.step === 'copies' && /同意した日時/.test(x.text) && /山田　花子/.test(x.text) && /☑ 4\./.test(x.text), '控え：同意した誓約書（全文・項目・日時・本名）', x.text.slice(0, 300));
  await shotAll('after_copies', null);
  await click('sy-copies-close');

  /* ── ④ 同意しない（黒服）→ 申し出 → 取り下げ → 再度 → 受付 ── */
  console.log('\n■ ④ 同意しない（退店の申し出）');
  const id2 = L.issue(B, 'KURO').id;
  await open('KURO'); x = await st();
  ok(x.ov && x.step === 'read', '黒服にも全面の誓約書');
  await click('sy-decline'); await sleep(200); x = await st();
  ok(x.step === 'decl1' && /退店を申し出ますか/.test(x.text) && /業務に復帰することはできません/.test(x.text), '1段目の確かめ（注意書きつき）');
  await shotAll('after_decl1', null);
  await click('sy-back'); await sleep(200); x = await st();
  ok(x.step === 'read', '「誓約書に戻る」で戻れる');
  await click('sy-decline'); await sleep(150); await click('sy-decl-go'); await sleep(200); x = await st();
  ok(x.step === 'decl2' && /自分の意思により退店（退職）することを申し出ます/.test(x.text) && x.next === true, '申し出の画面（文面の初期値）・最初は「確認へ」が押せない', x.text.slice(0, 200));
  const today = await ev("document.getElementById('sy-wish').value");
  ok(today === '2026-12-05', '希望日の既定は申し出の日（' + today + '）');
  await type('sy-sei', '山田'); await type('sy-mei', '黒男'); x = await st();
  ok(x.next === true, '「自分の意思」のチェックが無いと押せない');
  await ev("document.getElementById('sy-own').click(); 1"); await type('sy-wish', '2026-12-31'); x = await st();
  ok(x.next === false, '全部そろうと押せる');
  await shotAll('after_decl2', null);
  await click('sy-decl-next'); await sleep(200); x = await st();
  ok(x.step === 'decl3' && /12月31日/.test(x.text) && /山田　黒男/.test(x.text) && /受け付けると取り消せません/.test(x.text) && !/相談/.test(x.text), '最後の確かめ（希望日・本名・注意書き。「相談」の文は無い）', x.text.slice(0, 300));
  await shotAll('after_decl3', null);
  await click('sy-decl-send'); await sleep(900); x = await st();
  ok(x.step === 'declined' && /店舗管理者から連絡します/.test(x.text) && /12月31日/.test(x.text) && NO_BOSS(x.text), '申し出た画面：「店舗管理者から連絡します」・控え', x.text.slice(0, 300));
  ok(lastLog()[1] === "'同意しない（退店の申し出）" && lastLog()[12] === "'2026-12-31", '台帳に申し出（希望日）');
  await shotAll('after_declined', null);
  await open('KURO'); x = await st();
  ok(x.ov && x.step === 'declined', '開き直しても開けないまま（申し出た画面）');
  await click('sy-cancel'); await sleep(900); x = await st();
  ok(x.step === 'read' && x.calls.indexOf('CONFIRM') >= 0 && lastLog()[1] === "'申し出の取り下げ", '本人の取り下げ（確かめの後）→ 誓約書の画面に戻る', x.step);
  await click('sy-decline'); await sleep(150); await click('sy-decl-go'); await sleep(150);
  await type('sy-sei', '山田'); await type('sy-mei', '黒男'); await ev("document.getElementById('sy-own').click(); 1");
  await click('sy-decl-next'); await sleep(150); await click('sy-decl-send'); await sleep(900);
  L.adm(B, 'ADMIN', 'seiyakuAdminAccept', { issueId: id2 });
  await open('KURO'); x = await st();
  ok(x.step === 'accepted' && /12月5日に受け付けました（退職日 12月5日）/.test(x.text) && !/取り下げて/.test(x.text), '受け付けた後：「◯月◯日に受け付けました（退職日 ◯月◯日）」・取り下げのボタンは無い', x.text.slice(0, 300));
  await shotAll('after_accepted', null);
  await ev("Array.prototype.filter.call(document.querySelectorAll('#portalSeiyakuOverlay button'), function(b){ return /控え/.test(b.innerText); })[0].click(); 1"); await sleep(800); x = await st();
  ok(x.step === 'copies' && (x.text.match(/退店のお申し出（控え）/g) || []).length === 2, '控え：申し出（取り下げた分も）の全文が見られる', x.text.slice(0, 200));
  await click('sy-copies-close'); await sleep(200); x = await st();
  ok(x.step === 'accepted', '控えを閉じると受付の画面に戻る（開けないまま）');
  L.adm(B, 'ADMIN', 'seiyakuAdminWithdraw', { issueId: id2 });
  await open('KURO', '/portal.html', 2600); x = await st();
  ok(!x.ov && x.pd && !x.flag, '店舗管理者が取り下げた＝開ける・印も下りる', JSON.stringify({ ov: x.ov, pd: x.pd, flag: x.flag, step: x.step }));

  /* ── ⑤ 退職した人：控えだけ（ボス決定 12/5） ── */
  console.log('\n■ ⑤ 退職した人は控えだけ');
  const realRet = B.sb.isRetiredName_;
  B.sb.isRetiredName_ = (n) => n === L.NAMES.CAST || realRet(n);
  await open('CAST'); x = await st();
  ok(/ご利用いただけません/.test(x.content) && !x.ov && !x.pd, '退職した人：ホームは開かない（今までどおり）', x.content.slice(0, 120));
  await click('sy-retired-copies'); await sleep(800); x = await st();
  ok(x.step === 'copies' && /同意した日時/.test(x.text) && /山田　花子/.test(x.text) && !/山田　黒男|黒男/.test(x.text), '「控え」のボタン＝本人の控えだけが見られる（他人の分は出ない）', x.text.slice(0, 200));
  await shotAll('after_retired_copies', null);
  await click('sy-copies-close'); await sleep(200); x = await st();
  ok(!x.ov && /ご利用いただけません/.test(x.content), '閉じると退職の案内に戻る');
  B.sb.isRetiredName_ = realRet;

  ok(pageErrors.length === 0, '画面のエラー（例外）なし', pageErrors.join(' / '));
  ok(gasLog.every((g) => !/seiyakuAdmin/.test(g)), '画面からは管理の口（seiyakuAdmin…）を1回も呼んでいない');
} catch (e) {
  ok(false, '⛔試験の途中で例外', e.stack);
} finally {
  try { await cdp('Target.closeTarget', { targetId }); } catch (e) {}
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) {}
  server.close();
}
console.log('\n' + (fail ? '\x1b[31m✘ ' + fail + ' 件が失敗\x1b[0m（成功 ' + pass + '）\n  ・' + fails.join('\n  ・') : '\x1b[32m✔ 全' + pass + '件パス\x1b[0m'));
process.exit(fail ? 1 : 0);
