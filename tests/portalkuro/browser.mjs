#!/usr/bin/env node
/* ============================================================================
   👔 黒服はポータルでシフトの提出だけ（2026-12-04）の画面の通し試験（本物の portal.html をヘッドレス Chrome で開く）
     node tests/portalkuro/browser.mjs --html <portal.html> --fixtures <GAS の答え JSON> --side after|before --out <写真のフォルダ> [--shots]
   ・GAS の答えは lounge-ops の tests/kuroportal/fixtures.js が「本物の GAS の入口を偽のシートで走らせた答え」を書き出した物。
     画面は #u=<人>（開発の入口・LIFF を通らない）で開き、GAS 宛ての fetch をその答えで返す（画面の都合で答えを作らない）。
   ⛔外へは1本も出さない：本番の GAS（script.google.com）・Worker（portal-edge）・LINE の SDK は Chrome の側で塞ぐ（Network.setBlockedURLs）。
   ・見るもの：黒服社員・黒服バイト＝シフトの暦だけ（メニュー・ホーム・戻るボタン無し・どのボタンを呼んでもシフト）／頼んだ tab がシフトの口だけ／
     端末の覚えに席・予約・空席・お知らせが無い／覚えで開き直してもシフトだけ。キャスト・キャスト兼黒服＝今までどおりホームとメニュー。
     管理者＝管理者モードで黒服を選ぶと今までどおり全部・👤キャスト表示で黒服を選ぶとシフトだけ。
   ・--shots で iPad 横（1180×820・DPR2）・iPad 縦（820×1180・DPR2）・スマホ（390×844・DPR3）の写真を撮る。
============================================================================ */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const HTML = arg('html'), FIX = arg('fixtures'), SIDE = arg('side', 'after'), OUT = arg('out');
const SHOTS = process.argv.includes('--shots');
if (!HTML || !FIX || !OUT) { console.error('使い方: --html <portal.html> --fixtures <json> --side after|before --out <dir> [--shots]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const fx = JSON.parse(fs.readFileSync(FIX, 'utf8'));
const answers = fx[SIDE];
const NAMES = fx.names;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SIZES = { ipadL: { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true }, ipadP: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true }, phone: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true } };

let pass = 0, fail = 0; const fails = [];
const ok = (c, label, detail) => { if (c) { pass++; console.log('  \x1b[32m✔\x1b[0m ' + label); } else { fail++; fails.push(label); console.log('  \x1b[31m✘ ' + label + '\x1b[0m' + (detail ? '\n      ' + String(detail).slice(0, 300) : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 画面のファイルを配るだけの小さなサーバ（使ったことのないポート＝0 で OS に選ばせる・Service Worker の汚染を避ける）
const htmlText = fs.readFileSync(HTML);
const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/portal.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(htmlText); return; }
  res.writeHead(404); res.end('');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

// Chrome（ヘッドレス・使い捨てのプロフィール）
const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'kuroportal-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], detached: true }); // 子の描画プロセスごと止められるように組を分ける
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  const to = setTimeout(() => reject(new Error('Chrome が立ち上がりません')), 20000);
  chrome.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(to); resolve(m[1]); } });
});
// 見張り：5分で終わらなければ Chrome ごと止めて赤で終わる（固まった試験で Chrome を残さない）
setTimeout(() => { console.log('\x1b[31m⛔5分で終わらない＝止めました\x1b[0m'); try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) {} process.exit(3); }, 300000).unref();
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const waiting = new Map();
const pageErrors = [];
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text).slice(0, 300)); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify(Object.assign({ id, method, params }, sessionId ? { sessionId } : {}))); });

// GAS 宛ての fetch を答えの表で返す偽物（ページの全スクリプトより先に入る）
function mockSource(opts) {
  return `(function(){
    var A = ${JSON.stringify(answers)}; var DELAY = ${Number(opts.delay || 0)};
    window.__calls = []; window.__miss = [];
    ${opts.seed ? 'try{' + Object.keys(opts.seed).map((k) => 'localStorage.setItem(' + JSON.stringify(k) + ',' + JSON.stringify(opts.seed[k]) + ');').join('') + '}catch(e){}' : ''}
    function resp(o){ return new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } }); }
    var LIFF = ${JSON.stringify(opts.liff || '')}, LNAME = ${JSON.stringify(opts.liff ? NAMES[opts.liff] || opts.liff : '')};
    // 本番の道（LIFF → Worker の入口）を通すときだけ：LIFF の偽物（SDK は Chrome で塞いでいる）。⭐#u= を使わない＝edgeActive_() が true の道
    if (LIFF) window.liff = { init: function(){ return Promise.resolve(); }, isLoggedIn: function(){ return true; }, isInClient: function(){ return true; },
      getProfile: function(){ return Promise.resolve({ userId: LIFF, displayName: LNAME }); }, getIDToken: function(){ return 'fake-idt'; }, login: function(){}, logout: function(){} };
    function respH(o, st, h){ return new Response(JSON.stringify(o), { status: st || 200, headers: Object.assign({ 'content-type': 'application/json' }, h || {}) }); }
    window.fetch = function(input, init){
      var u = String(input && input.url || input);
      var later = function(o){ return new Promise(function(r){ setTimeout(function(){ r(resp(o)); }, DELAY); }); };
      if (u.indexOf('portal-edge') >= 0) {
        var pth = new URL(u).pathname; window.__calls.push('EDGE ' + pth);
        if (pth === '/portal/auth') return Promise.resolve(respH({ ok: true, token: 'tok', exp: Math.floor(Date.now() / 1000) + 3600 }));
        if (pth === '/portal/maint') return Promise.resolve(respH({ on: false }));
        if (pth === '/portal/perf') return Promise.resolve(respH({ ok: true }));
        if (pth === '/portal/home') return Promise.resolve(respH({ ok: false, error: 'use_gas' }, 409, { 'x-edge-home': 'use-gas' })); // 「今日」は GAS の homerest へ（Worker の中身はここでは作らない）
        var bd = {}; try { bd = JSON.parse((init && init.body) || '{}'); } catch (e) {}
        if (pth === '/portal/rget') {
          var q2 = new URLSearchParams(String(bd.q || '').replace(/^[?]/, ''));
          var key2 = [LIFF, q2.get('tab') || '', q2.get('viewAs') || '', q2.get('pv') || ''].join('|');
          window.__calls.push('GET ' + (q2.get('tab') || '(なし)'));
          var g2 = A.get[key2]; if (!g2) { window.__miss.push(key2); g2 = { ok: false, error: 'nofixture' }; }
          return Promise.resolve(respH(g2, 200, { 'x-edge-relay': 'sent' }));
        }
        if (pth === '/portal/relay') {
          window.__calls.push('POST ' + bd.action);
          var p2 = A.post[LIFF + '|' + bd.action]; if (!p2) { window.__miss.push(LIFF + '|' + bd.action); p2 = { ok: false, error: 'nofixture' }; }
          return Promise.resolve(respH(p2, 200, { 'x-edge-relay': 'sent' }));
        }
        return Promise.resolve(respH({ ok: false }, 404));
      }
      if (u.indexOf('action=portalMaintenance') >= 0) return Promise.resolve(resp({ on: false }));
      if (u.indexOf('script.google.com') >= 0) {
        var method = String((init && init.method) || 'GET').toUpperCase();
        if (method === 'POST') {
          var b = {}; try { b = JSON.parse(init.body); } catch (e) {}
          var k = String(b.userId) + '|' + String(b.action);
          window.__calls.push('POST ' + b.action);
          var a = A.post[k]; if (!a) { window.__miss.push(k); a = { ok: false, error: 'nofixture' }; }
          return later(a);
        }
        var q = new URL(u).searchParams;
        if (q.get('action') === 'portal') {
          var key = [q.get('userId'), q.get('tab') || '', q.get('viewAs') || '', q.get('pv') || ''].join('|');
          window.__calls.push('GET ' + (q.get('tab') || '(なし)') + (q.get('viewAs') ? '@' + q.get('viewAs') : '') + (q.get('pv') ? ' pv' : ''));
          var g = A.get[key]; if (!g) { window.__miss.push(key); g = { ok: false, error: 'nofixture' }; }
          return later(g);
        }
      }
      window.__calls.push('OTHER ' + u.slice(0, 80));
      return Promise.reject(new TypeError('blocked in test'));
    };
    try { navigator.sendBeacon = function(){ window.__calls.push('BEACON'); return true; }; } catch (e) {}
  })();`;
}

async function openPage(who, size, opts = {}) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
  await s('Network.setBlockedURLs', { urls: ['*script.google.com*', '*portal-edge*', '*workers.dev*', '*line-scdn.net*', '*line.me*', '*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await s('Emulation.setDeviceMetricsOverride', SIZES[size]);
  await s('Page.addScriptToEvaluateOnNewDocument', { source: mockSource(opts) });
  // ⚠️開発の入口（#u=）は読み込みの途中で loadPortal を同期で呼ぶ＝その時点では後ろの var（HOME_CACHE_VER・contentTargetId）がまだ入っておらず、
  //   最初の1回の答えは「相手が替わった」として捨てられる（前の版も同じ・LIFF の本番の道は非同期なので起きない）。
  //   ⭐本番の道（LIFF の後に loadPortal）と同じ順にするため、読み終えてからもう一度 loadPortal() を呼ぶ。
  const nav = opts.liff
    ? async () => { await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/portal.html?v=' + Date.now() }); await sleep(opts.wait || 4200); } // LIFF の道＝読み終えた後に非同期で loadPortal（本番と同じ）
    : async () => { await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/portal.html?v=' + Date.now() + '#u=' + who }); await sleep(1200); await s('Runtime.evaluate', { expression: 'loadPortal(); 1' }); await sleep(opts.wait || 2600); };
  await nav();
  const ev = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };
  const shot = async (name) => { const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const p = path.join(OUT, name + '.png'); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
  const close = async () => { try { await cdp('Target.closeTarget', { targetId }); } catch (e) {} };
  return { ev, shot, close, nav, s };
}
const STATE = `(function(){
  var c = document.getElementById('content'), nav = document.getElementById('navbar'), sb = document.getElementById('submit-bar');
  var keys = []; for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
  var home = keys.filter(function(k){ return k.indexOf('portalHome:') === 0; }).map(function(k){ var o = {}; try { o = JSON.parse(localStorage.getItem(k)); } catch (e) {} return { k: k, keys: Object.keys((o && o.d) || {}) }; });
  return { tab: currentTab, days: c ? c.querySelectorAll('.day').length : -1, text: c ? c.innerText : '', menu: c ? /メニュー/.test(c.innerText) : null,
    navText: nav ? nav.innerText : '', navShown: nav ? nav.style.display : '', submitShown: sb ? sb.style.display : '', calls: window.__calls.slice(), miss: window.__miss.slice(), home: home,
    pd: portalData ? Object.keys(portalData).join(',') : null, hs: (typeof _homeShift !== 'undefined') ? JSON.stringify(_homeShift) : '', html: c ? c.innerHTML.slice(0, 300) : '',
    menuBtns: c ? Array.prototype.map.call(c.querySelectorAll('button[onclick^="switchTab"]'), function(b){ return b.innerText.replace(/\\s+/g, ' ').trim(); }) : [],
    subtabs: c ? Array.prototype.map.call(c.querySelectorAll('[onclick^="statsSubSwitch"]'), function(b){ return b.innerText.trim(); }) : [],
    banner: (document.getElementById('preview-banner') || {}).innerText || '', kuro: (typeof kuroOnlyNow_ === 'function') ? kuroOnlyNow_() : null };
})()`;
const SHIFT_TABS = ['homelite', 'homerest', 'tokubetsu', 'shoprest', 'tobancan', 'home', 'decbonus', 'stats', 'skill']; // 黒服に許した口（GAS の PORTAL_KURO_ALLOW_TABS_ と同じ）
const KURO_MENU = ['お知らせ', 'シフト提出', '給与明細', 'スキルテスト'];
// メニューのボタンの文字（未読の数・絵文字を除いた名前）。KURO_MENU に無い名前はそのまま返す＝余計なボタンがあれば赤
const btns = (x) => x.menuBtns.map((b) => KURO_MENU.filter((m) => b.indexOf(m) >= 0)[0] || b);
const NOT_FOR_KURO = /今日の予約|空席|呼び出し|ヘルプ|今月のあなた|予約管理|顧客管理|席リクエスト|売上明細|ランキング|伝票|ワイン|誕生日/;
const tabsOf = (calls) => calls.filter((c) => /^GET /.test(c)).map((c) => c.slice(4).split(/[@ ]/)[0]);
const REST = ['seats', 'working', 'reservations', 'vacancy'];

try {
  console.log('\n■ 画面の通し試験（' + SIDE + '・' + path.basename(HTML) + '）');
  const kuroCase = async (who) => {
    const label = who === 'KURO' ? '黒服社員' : '黒服バイト';
    const P = await openPage(who, 'ipadL');
    const st = await P.ev(STATE);
    if (SIDE === 'before') {
      ok(st.menu === true, label + '（前の版）：ホームとメニューが出ていた（比べの前提）', st.text.slice(0, 120));
      if (SHOTS) {
        for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await P.shot(SIDE + '_' + who + '_' + sz); }
        await P.ev("switchTab('shift'); 1"); await sleep(400); await P.shot(SIDE + '_' + who + '_phone_shift');
        await P.s('Emulation.setDeviceMetricsOverride', SIZES.ipadL); await P.nav(); await P.ev("switchTab('shift'); 1"); await sleep(400); await P.shot(SIDE + '_' + who + '_ipadL_shift');
      }
      await P.close(); return st;
    }
    ok(st.tab === 'home' && st.kuro === true, label + '：開いたら黒服のホーム', JSON.stringify({ tab: st.tab, kuro: st.kuro, html: st.html }));
    ok(JSON.stringify(btns(st)) === JSON.stringify(KURO_MENU), label + '：メニューはお知らせ・シフト提出・給与明細・スキルテストの4つだけ（' + st.menuBtns.join('／') + '）', JSON.stringify(st.menuBtns));
    ok(/12月の特別ボーナス/.test(st.text), label + '：ホームに12月の特別ボーナスのカード（5つ目）', st.text.slice(0, 200));
    ok(/次の出勤/.test(st.text) && /18:00/.test(st.text), label + '：ホームに次の出勤のカード（シフトの情報）', st.text.slice(0, 200));
    ok(!NOT_FOR_KURO.test(st.text), label + '：ホームに予約・空席・呼び出し・成績などの文字が無い', (st.text.match(NOT_FOR_KURO) || [''])[0] + ' / ' + st.text.slice(0, 200));
    ok(/テスト全員あての知らせ/.test(st.text), label + '：未読のお知らせ（全員あて）がホームに出る', st.text.slice(0, 200));
    const tabs = tabsOf(st.calls);
    ok(tabs.length > 0 && tabs.every((t) => SHIFT_TABS.indexOf(t) >= 0), label + '：画面が頼んだ GAS の口は許した口だけ（' + Array.from(new Set(tabs)).join('・') + '）', st.calls.join(' / '));
    ok(st.miss.length === 0, label + '：答えの表に無い依頼をしていない', st.miss.join(' / '));
    ok(st.home.length === 1 && /^portalHome:v8e?:/.test(st.home[0].k) && REST.every((k) => st.home[0].keys.indexOf(k) < 0) && st.home[0].keys.indexOf('shifts') >= 0 && st.home[0].keys.indexOf('notices') >= 0, label + '：端末の覚え（v8）にシフト・お知らせはあり・席／出勤中／予約／空席は無い', JSON.stringify(st.home));
    // 5つ以外はどの道から呼んでもホーム
    await P.ev("switchTab('yoyaku'); 1"); await sleep(200); let sx = await P.ev(STATE);
    ok(sx.tab === 'home' && sx.kuro === true, label + '：switchTab(yoyaku) はホームへ戻す');
    await P.ev("switchTab('customers'); switchTab('wine'); switchTab('kyuritsu'); switchTab('hair'); switchTab('seatreq'); renderTab('custbday'); 1"); await sleep(300); sx = await P.ev(STATE);
    ok(sx.tab === 'home' && !NOT_FOR_KURO.test(sx.text), label + '：顧客・ワイン・成績・領収書・席リクエスト・誕生日も、どの道から呼んでもホーム');
    // シフト提出
    await P.ev("switchTab('shift'); 1"); await sleep(400); sx = await P.ev(STATE);
    ok(sx.tab === 'shift' && sx.days >= 28 && /ホーム/.test(sx.navText) && sx.submitShown === 'block', label + '：シフト提出（暦・提出の帯・‹ ホーム）', sx.navText);
    const opened = await P.ev("(function(){ var d = Array.prototype.slice.call(document.querySelectorAll('#content .day')).filter(function(x){ return x.getAttribute('onclick'); })[12]; if (!d) return 'noday'; d.click(); return document.getElementById('picker-overlay').classList.contains('show') ? 'open' : 'closed'; })()");
    ok(opened === 'open' && /黒服フル/.test(await P.ev("document.getElementById('picker-grid').innerText")), label + '：日を押すと選び方（黒服の枠）＝シフトの中身は今のまま', opened);
    if (SHOTS) { await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone); await P.nav(); await P.ev("switchTab('shift'); 1"); await sleep(400); await P.ev("(function(){ var d = Array.prototype.slice.call(document.querySelectorAll('#content .day')).filter(function(x){ return x.getAttribute('onclick'); })[12]; d && d.click(); return 1; })()"); await sleep(300); await P.shot(SIDE + '_' + who + '_phone_picker'); await P.ev('closePicker(); 1'); await P.s('Emulation.setDeviceMetricsOverride', SIZES.ipadL); await P.nav(); }
    await P.ev("closePicker(); 1");
    // お知らせ
    await P.ev("switchTab('board'); 1"); await sleep(300); sx = await P.ev(STATE);
    ok(sx.tab === 'board' && /テスト黒服あての知らせ/.test(sx.text) && /テスト全員あての知らせ/.test(sx.text) && !/テストキャストあての知らせ/.test(sx.text), label + '：お知らせ＝黒服あて・全員あてが見える（キャストあては見えない）', sx.text.slice(0, 200));
    // 給与明細
    statsKey: {
      await P.ev("switchTab('stats'); 1"); await sleep(600); sx = await P.ev(STATE);
      ok(sx.tab === 'stats' && JSON.stringify(sx.subtabs) === JSON.stringify(['給与明細']), label + '：給与明細のサブタブは「給与明細」だけ（売上明細・成績・伝票・ランキング無し）', JSON.stringify(sx.subtabs));
      ok(/給与明細/.test(sx.navText) && !/売上/.test(sx.navText), label + '：上の帯の題は「給与明細」（「売上・給与」と書かない）', sx.navText);
      ok(!/売上明細|ランキング|伝票/.test(sx.text) && tabsOf(sx.calls).indexOf('stats') >= 0, label + '：給与明細の画面に売上明細・ランキング・伝票が出ない（tab=stats を1本だけ）', sx.text.slice(0, 160));
      await P.ev("statsSubSwitch('sales'); statsSubSwitch('ranking'); 1"); await sleep(200); const sy = await P.ev(STATE);
      ok(JSON.stringify(sy.subtabs) === JSON.stringify(['給与明細']) && tabsOf(sy.calls).every((t) => SHIFT_TABS.indexOf(t) >= 0), label + '：statsSubSwitch(sales/ranking) を呼んでも給与明細のまま・ランキングを取りに行かない');
      if (SHOTS) { await P.shot(SIDE + '_' + who + '_ipadL_pay'); }
    }
    // スキルテスト
    await P.ev("switchTab('skill'); 1"); await sleep(600); sx = await P.ev(STATE);
    ok(sx.tab === 'skill' && /初級/.test(sx.text), label + '：スキルテストの級の一覧が出る', sx.text.slice(0, 160));
    ok(sx.miss.length === 0 && tabsOf(sx.calls).every((t) => SHIFT_TABS.indexOf(t) >= 0), label + '：ここまで頼んだ口は全部許した口・表に無い依頼なし', sx.calls.join(' / ') + ' / miss ' + sx.miss.join(','));
    if (SHOTS) {
      for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await P.shot(SIDE + '_' + who + '_' + sz); }
      await P.ev("switchTab('board'); 1"); await sleep(300); await P.shot(SIDE + '_' + who + '_phone_board');
      await P.ev("switchTab('shift'); 1"); await sleep(400); await P.shot(SIDE + '_' + who + '_phone_shift');
    }
    // 覚えで開き直す（答えを遅らせる＝覚えで先に描いた画面を見る）
    await P.close();
    const P2 = await openPage(who, 'ipadL', { delay: 2500, wait: 1200 });
    const st3 = await P2.ev(STATE);
    ok(st3.tab === 'home' && st3.kuro === true && !NOT_FOR_KURO.test(st3.text), label + '：答えが届く前（端末の覚えで先に描いた画面）も黒服のホーム（予約・空席を一瞬も出さない）', st3.text.slice(0, 120));
    await P2.close();
    return st;
  };
  await kuroCase('KURO');
  await kuroCase('KUROB');

  // 前の版の覚え（v7・客名入り）が端末に残っていても出さない
  if (SIDE === 'after') {
    const old = JSON.stringify({ t: Date.now() - 60000, u: 'KURO', m: 'c', va: '', d: { ok: true, name: NAMES.KURO, isAdmin: false, staffRole: '黒服社員', reservations: [{ customer: '客甲のなまえ', time: '20:00', tantouCast: 'x' }], notices: [{ title: '古いお知らせ' }], shifts: {} } });
    const P = await openPage('KURO', 'ipadL', { seed: { 'portalHome:v7e:KURO:c:': old, 'portalHome:v7:KURO:c:': old }, delay: 1500, wait: 800 });
    const st = await P.ev(STATE);
    ok(!/客甲のなまえ|古いお知らせ/.test(st.text), '前の版の覚え（v7・客名・お知らせ入り）が端末に残っていても、開いた直後から出さない', st.text.slice(0, 120));
    await sleep(2500);
    const st2 = await P.ev(STATE);
    ok(st2.home.every((h) => /^portalHome:v8e?:/.test(h.k)), '答えが届いて覚え直したら、前の版の覚え（v7）は消える', JSON.stringify(st2.home.map((h) => h.k)));
    await P.close();
  }

  // 本番の道（LIFF → Worker の入口 portal-edge）：#u= を使わない。黒服は Worker の「今日」（/portal/home）を呼ばない（edgeKick_ の黒服の判定）
  if (SIDE === 'after') {
    for (const who of ['KURO', 'CAST']) {
      const P = await openPage(who, 'ipadL', { liff: who });
      const st = await P.ev(STATE);
      const edge = st.calls.filter((c) => /^EDGE /.test(c));
      ok(edge.indexOf('EDGE /portal/auth') >= 0 && st.calls.some((c) => /^GET homelite/.test(c)), who + '（Worker の道）：Worker の入口で本人確認し、ホームを Worker 経由で取った', st.calls.join(' / '));
      if (who === 'KURO') {
        ok(st.tab === 'home' && st.kuro === true && edge.indexOf('EDGE /portal/home') < 0, '黒服社員（Worker の道）：Worker の「今日」（/portal/home）を呼ばない・黒服のホーム', st.calls.join(' / '));
        ok(tabsOf(st.calls).every((t) => SHIFT_TABS.indexOf(t) >= 0) && st.miss.length === 0, '黒服社員（Worker の道）：頼んだ口は許した口だけ', st.calls.join(' / '));
      } else {
        ok(edge.indexOf('EDGE /portal/home') >= 0 && st.tab === 'home' && st.kuro !== true && st.menu === true, 'キャスト（Worker の道）：今までどおり Worker の「今日」を呼ぶ（この道を本当に通った確かめ）', st.calls.join(' / '));
      }
      await P.close();
    }
  }

  for (const who of ['CAST', 'CASTKURO']) {
    const label = who === 'CAST' ? 'キャスト' : 'キャスト兼黒服（役割キャスト）';
    const P = await openPage(who, 'ipadL');
    const st = await P.ev(STATE);
    ok(st.tab === 'home' && st.menu === true && st.kuro !== true, label + '：今までどおりホームとメニュー', st.text.slice(0, 120));
    await P.ev("switchTab('shift'); 1"); await sleep(300);
    const st2 = await P.ev(STATE);
    ok(st2.days >= 28 && /ホーム/.test(st2.navText), label + '：シフト提出を開くと「‹ ホーム」の帯（今までどおり）', st2.navText);
    if (SHOTS) {
      for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await P.shot(SIDE + '_' + who + '_' + sz); }
      await P.ev("switchTab('shift'); 1"); await sleep(300); await P.shot(SIDE + '_' + who + '_phone_shift');
      await P.s('Emulation.setDeviceMetricsOverride', SIZES.ipadL); await P.nav(); await P.ev("switchTab('shift'); 1"); await sleep(400); await P.shot(SIDE + '_' + who + '_ipadL_shift');
    }
    await P.close();
  }

  // 管理者：管理者モードで黒服を選ぶ＝今までどおり／👤キャスト表示で黒服を選ぶ＝シフトだけ
  {
    const P = await openPage('ADMIN', 'ipadL');
    let st = await P.ev(STATE);
    ok(st.tab === 'home' && /メニュー/.test(st.text), '管理者：開いたら管理者のホーム（今までどおり）', st.text.slice(0, 120));
    await P.ev("adminChange(" + JSON.stringify(NAMES.KURO) + "); 1"); await sleep(1500);
    st = await P.ev(STATE);
    ok(st.tab === 'home' && st.menu === true && st.kuro !== true, '管理者モードで黒服を選ぶ＝今までどおりホームとメニュー（代理の作業）', st.text.slice(0, 120));
    if (SHOTS) await P.shot(SIDE + '_ADMIN_viewas_kuro_ipadL');
    await P.ev("setPreviewMode(true); adminChange(" + JSON.stringify(NAMES.KURO) + "); 1"); await sleep(1500);
    st = await P.ev(STATE);
    if (SIDE === 'after') {
      ok(st.tab === 'home' && st.kuro === true && /プレビュー中/.test(st.banner) && !NOT_FOR_KURO.test(st.text), '👤キャスト表示で黒服を選ぶ＝黒服が見る画面（黒服のホーム）＋プレビュー中の帯', st.text.slice(0, 120) + ' / ' + st.banner);
      ok(JSON.stringify(btns(st)) === JSON.stringify(KURO_MENU), '👤キャスト表示（黒服）のメニューも4つだけ', JSON.stringify(st.menuBtns));
      await P.ev("adminChange(" + JSON.stringify(NAMES.CAST) + "); 1"); await sleep(1500);
      const st2 = await P.ev(STATE);
      ok(st2.tab === 'home' && st2.menu === true, '👤キャスト表示でキャストを選ぶ＝今までどおりホームとメニュー', st2.text.slice(0, 120));
      await P.ev("adminChange(" + JSON.stringify(NAMES.KURO) + "); 1"); await sleep(1500);
      if (SHOTS) await P.shot(SIDE + '_ADMIN_preview_kuro_ipadL');
      await P.ev("setPreviewMode(false); 1"); await sleep(500);
      const st3 = await P.ev(STATE);
      ok(st3.tab === 'home' && st3.kuro !== true && /メニュー/.test(st3.text), '「管理者に戻る」で管理者のホームに戻る', st3.text.slice(0, 120));
    } else if (SHOTS) await P.shot(SIDE + '_ADMIN_preview_kuro_ipadL');
    await P.close();
  }
} catch (e) {
  ok(false, '⛔途中で例外（残りは走っていない）', e && e.stack);
} finally {
  try { ws.close(); } catch (e) {}
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { try { chrome.kill('SIGKILL'); } catch (e2) {} } // ⛔Chrome を残さない（子の描画プロセスも）
  await sleep(500);
  server.close();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
}
if (pageErrors.length) console.log('ページの例外:\n  ' + pageErrors.join('\n  '));
console.log('\n' + (fail ? '\x1b[31m✘ ' + fail + ' 件が失敗\x1b[0m（成功 ' + pass + '）\n  ・' + fails.join('\n  ・') : '\x1b[32m✔ 全' + pass + '件パス\x1b[0m'));
process.exit(fail ? 1 : 0);
