#!/usr/bin/env node
/* ============================================================================
   🕘 全員シフト（管理者だけ）の「開店準備（19時〜）に入れる人」（2026-12-04 ボス）の画面の通し試験。本物の portal.html をヘッドレス Chrome で開く。
     node tests/portalopenprep/browser.mjs --html <portal.html> --kurofix <GAS の答え JSON> --side after|before --out <写真のフォルダ> [--shots]
   ・--kurofix は lounge-ops の `node tests/kuroportal/fixtures.js <出力>` が書く「本物の GAS の入口を偽のシートで走らせた答え」（ホーム・名簿の答えに使う）。
   ・tab=openprep の答えは tests/portalopenprep/openprep_real.json＝lounge-ops tests/csnopen の偽の世界（adminWorld）で
     本物の csnOpenPrepPortal_('62') を走らせた答え（架空の名前・12/4〜12/12・🕘・admin:true・0人・休を含む）。長い名前の場面だけ名前を1つ差し替える。
     ⚠️これは @1115 の答え（管理者が入り people[].admin がある）＝「来ても画面は👑を出さない・人を選ばない」を見るための古い答え。
   ・tests/portalopenprep/openprep_1117.json＝同じ偽の世界で GAS @1117（clasp pull --versionNumber 1117 のファイルそのまま）の
     csnOpenPrepPortal_('62') と LINE の一覧の文面 csnOpenPrepText_ を走らせた答え＝今の本番の形（管理者なし・admin の項目なし）。
     画面の名前の欄の各行が LINE の一覧の行と1文字も違わないことを見る（10番）。
   ・tab=shiftMgmt の答えはここで作る（全員シフトの表＝見出し 'M/D'・この試験の焦点ではない）。
   ・時計は 2026-12-04 20:00（日本時間）に固定（答えの日付と合わせる）。
   ⛔外へは1本も出さない：本番の GAS・Worker・LINE の SDK は Chrome の側で塞ぐ（Network.setBlockedURLs）。Chrome は終わりに必ず止める。
============================================================================ */
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const HTML = arg('html'), FIX = arg('kurofix'), SIDE = arg('side', 'after'), OUT = arg('out');
const SHOTS = process.argv.includes('--shots');
if (!HTML || !FIX || !OUT) { console.error('使い方: --html <portal.html> --kurofix <json> --side after|before --out <dir> [--shots]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const HERE = path.dirname(fileURLToPath(import.meta.url));
const KF = JSON.parse(fs.readFileSync(FIX, 'utf8')).after.get;   // ホーム・名簿の答え（黒服5つの後の GAS）
const OP_REAL = JSON.parse(fs.readFileSync(path.join(HERE, 'openprep_real.json'), 'utf8'));
const OP1117 = JSON.parse(fs.readFileSync(path.join(HERE, 'openprep_1117.json'), 'utf8'));   // { portal: GAS @1117 の答え, text: 同じ世界の LINE の一覧の文面 }
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SIZES = { ipadL: { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true }, ipadP: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true }, phone: { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, pc: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false } };
const LONG = 'とてもながいげんじなのキャストさんたいけんにゅうてんABCDEFGHIJKLMNOPQRSTUVWXYZ';

let pass = 0, fail = 0; const fails = [];
const ok = (c, label, detail) => { if (c) { pass++; console.log('  \x1b[32m✔\x1b[0m ' + label); } else { fail++; fails.push(label); console.log('  \x1b[31m✘ ' + label + '\x1b[0m' + (detail ? '\n      ' + String(detail).slice(0, 400) : '')); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 答え
function shiftMgmtAnswer(withLong) {
  const headers = []; for (let d = 1; d <= 31; d++) headers.push('12/' + d);
  const cells = (pick) => { const o = {}; headers.forEach((h, i) => { const v = pick(i + 1); if (v) o[h] = v; }); return o; };
  const rows = [
    { name: 'はなこ', role: 'キャスト', cells: cells((d) => (d % 7 === 6 ? '' : '20:00-24:00')), pending: {} },
    { name: 'つきこ', role: 'キャスト', cells: cells((d) => (d % 3 === 0 ? '休み' : '20:00-24:00')), pending: { '12/20': '20:00～24:00' } },
    { name: 'おーなー', role: 'キャスト', cells: cells((d) => (d === 7 ? '休み' : d === 9 ? '欠勤' : '19:00-24:00')), pending: {} },
    { name: 'てんちょう', role: '黒服社員', cells: cells((d) => (d === 8 ? '18:00-26:00' : '')), pending: {} }
  ];
  if (withLong) rows.push({ name: LONG, role: 'キャスト', cells: cells(() => '20:00-24:00'), pending: {} });
  return { ok: true, name: '管理者', isAdmin: true, shiftData: { headers, rows } };
}
function opAnswer(mode) {
  const a = JSON.parse(JSON.stringify(OP_REAL));
  if (mode === 'long') a.days.forEach((d) => { if (d.md === '12/5') { d.people.push({ name: LONG, open: true, admin: true }); d.n = d.people.length; } if (d.md === '12/7') { d.people.forEach((p) => { if (p.name === 'つきこ') p.name = LONG; }); } });
  return a;
}
// openprep の場面：ok＝本物の答え／long＝長い名前／missing＝口の無い GAS（@1114＝管理者の viewAs なしは「キャスト一覧だけ」の答え）／err＝ok:false／net＝通信不良／bad＝形の崩れ
function opFor(mode) {
  if (mode === 'ok' || mode === 'long') return { body: opAnswer(mode) };
  if (mode === 'missing') return { body: KF['ADMIN|||'] };
  if (mode === 'err') return { body: { ok: false, error: '開店準備の一覧を作れませんでした' } };
  if (mode === 'bad') return { body: { ok: true, days: 'x' } };
  if (mode === 'net') return { net: true };
  throw new Error('mode?');
}

// 画面のファイルを配るだけの小さなサーバ
const htmlText = fs.readFileSync(HTML);
const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/portal.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(htmlText); return; }
  res.writeHead(404); res.end('');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'openprep-chrome-'));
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
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') pageErrors.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text).slice(0, 300)); if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify(Object.assign({ id, method, params }, sessionId ? { sessionId } : {}))); });

function mockSource(o) {
  const NOW = Date.parse(o.now || '2026-12-04T20:00:00+09:00');
  return `(function(){
    var RD = Date, OFF = ${NOW} - RD.now();
    function FD(){ if (!(this instanceof FD)) return new RD(RD.now() + OFF).toString(); var a = Array.prototype.slice.call(arguments); return a.length ? new (Function.prototype.bind.apply(RD, [null].concat(a)))() : new RD(RD.now() + OFF); }
    FD.prototype = RD.prototype; FD.now = function(){ return RD.now() + OFF; }; FD.parse = RD.parse; FD.UTC = RD.UTC; window.Date = FD;
    var KF = ${JSON.stringify(KF)}, SM = ${JSON.stringify(o.shiftMgmt)}, OP = ${JSON.stringify(o.op)}, OPDELAY = ${Number(o.opDelay || 0)}, OPQ = ${JSON.stringify(o.opQ || [])}, LIFF = ${JSON.stringify(o.liff || '')};
    window.__calls = []; window.__miss = []; window.__opCount = 0;
    function resp(x, h){ return new Response(JSON.stringify(x), { status: 200, headers: Object.assign({ 'content-type': 'application/json' }, h || {}) }); }
    if (LIFF) window.liff = { init: function(){ return Promise.resolve(); }, isLoggedIn: function(){ return true; }, isInClient: function(){ return true; },
      getProfile: function(){ return Promise.resolve({ userId: LIFF, displayName: '管理者' }); }, getIDToken: function(){ return 'fake-idt'; }, login: function(){}, logout: function(){} };
    function answerGet(q, uid, hdr){
      var tab = q.get('tab') || '';
      window.__calls.push('GET ' + (tab || '(なし)') + (q.get('days') ? ' days=' + q.get('days') : '') + (q.get('viewAs') ? '@' + q.get('viewAs') : ''));
      if (tab === 'shiftMgmt') return Promise.resolve(resp(SM, hdr));
      if (tab === 'openprep') {
        window.__opCount++;
        var one = OPQ.length ? OPQ.shift() : { body: OP.body, net: OP.net, delay: OPDELAY };   // 順番に使う答え（古い答え→新しい答えの場面）
        return new Promise(function(r, j){ setTimeout(function(){ if (one.net) j(new TypeError('Failed to fetch')); else r(resp(one.body, hdr)); }, one.delay || 0); });
      }
      var key = [uid, tab, q.get('viewAs') || '', q.get('pv') || ''].join('|');
      var g = KF[key]; if (!g) { window.__miss.push(key); g = { ok: false, error: 'nofixture' }; }
      return Promise.resolve(resp(g, hdr));
    }
    window.fetch = function(input, init){
      var u = String(input && input.url || input);
      var method = String((init && init.method) || 'GET').toUpperCase();
      if (u.indexOf('portal-edge') >= 0) {
        var pth = new URL(u).pathname; window.__calls.push('EDGE ' + pth);
        if (pth === '/portal/auth') return Promise.resolve(resp({ ok: true, token: 'tok', exp: Math.floor(Date.now() / 1000) + 3600 }));
        if (pth === '/portal/maint') return Promise.resolve(resp({ on: false }));
        if (pth === '/portal/perf') return Promise.resolve(resp({ ok: true }));
        if (pth === '/portal/home') return Promise.resolve(new Response(JSON.stringify({ ok: false, error: 'use_gas' }), { status: 409, headers: { 'content-type': 'application/json', 'x-edge-home': 'use-gas' } }));
        var bd = {}; try { bd = JSON.parse((init && init.body) || '{}'); } catch (e) {}
        if (pth === '/portal/rget') return answerGet(new URLSearchParams(String(bd.q || '').replace(/^[?]/, '')), LIFF, { 'x-edge-relay': 'sent' });
        if (pth === '/portal/relay') { window.__calls.push('POST ' + bd.action); return Promise.resolve(resp({ ok: true }, { 'x-edge-relay': 'sent' })); }
        return Promise.resolve(resp({ ok: false }));
      }
      if (u.indexOf('action=portalMaintenance') >= 0) return Promise.resolve(resp({ on: false }));
      if (u.indexOf('script.google.com') >= 0) {
        if (method === 'POST') { var b = {}; try { b = JSON.parse(init.body); } catch (e) {} window.__calls.push('POST ' + b.action); return Promise.resolve(resp({ ok: true })); }
        var q = new URL(u).searchParams;
        if (q.get('action') === 'portal') return answerGet(q, q.get('userId'));
      }
      window.__calls.push('OTHER ' + u.slice(0, 80));
      return Promise.reject(new TypeError('blocked in test'));
    };
    try { navigator.sendBeacon = function(){ return true; }; } catch (e) {}
  })();`;
}

async function openPage(who, size, o = {}) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp(m, p, sessionId);
  await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
  await s('Network.setBlockedURLs', { urls: ['*script.google.com*', '*portal-edge*', '*workers.dev*', '*line-scdn.net*', '*line.me*', '*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
  await s('Emulation.setDeviceMetricsOverride', SIZES[size]);
  const opt = { shiftMgmt: o.shiftMgmt || shiftMgmtAnswer(o.mode === 'long'), op: o.op || opFor(o.mode || 'ok'), opDelay: o.opDelay || 0, opQ: o.opQ, now: o.now, liff: o.liff };
  await s('Page.addScriptToEvaluateOnNewDocument', { source: mockSource(opt) });
  const nav = o.liff
    ? async () => { await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/portal.html?v=' + Date.now() }); await sleep(4200); }
    : async () => { await s('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/portal.html?v=' + Date.now() + '#u=' + who }); await sleep(1200); await s('Runtime.evaluate', { expression: 'loadPortal(); 1' }); await sleep(2600); };
  await nav();
  const ev = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };
  const shot = async (name, full) => {
    let clip;
    if (full) { const m = await s('Page.getLayoutMetrics'); const cs = m.cssContentSize || m.contentSize; clip = { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 4000), scale: 1 }; }
    const r = await s('Page.captureScreenshot', Object.assign({ format: 'png' }, full ? { captureBeyondViewport: true, clip } : { captureBeyondViewport: false }));
    const p = path.join(OUT, name + '.png'); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); return p;
  };
  const close = async () => { try { await cdp('Target.closeTarget', { targetId }); } catch (e) {} };
  return { ev, shot, close, nav, s };
}

const ST = `(function(){
  var c = document.getElementById('content');
  var card = document.querySelector('#smgmt-op-day .smgmt-op-card'), row = document.getElementById('smgmt-op-row'), list = document.getElementById('smgmt-op-list');
  var cells = row ? Array.prototype.map.call(row.querySelectorAll('td'), function(t){ return t.innerText.trim(); }) : null;
  var lines = list ? Array.prototype.map.call(list.querySelectorAll('.smgmt-op-line'), function(t){ return t.innerText.replace(/\\s+/g, ' ').trim(); }) : null;
  var sheet = document.getElementById('smgmt-sheet');
  // はみ出し：ページの横スクロール・カード／一覧の中身が枠からはみ出していないか（表の横スクロールの枠 smgmt-grid-outer の中は今までどおり横に送れる）
  var over = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) over.push('page ' + document.documentElement.scrollWidth + '>' + window.innerWidth);
  Array.prototype.forEach.call(document.querySelectorAll('.smgmt-op-card, .smgmt-op-list'), function(box){
    var br = box.getBoundingClientRect();
    if (br.right > window.innerWidth + 1) over.push('box ' + box.className + ' right ' + br.right);
    Array.prototype.forEach.call(box.querySelectorAll('*'), function(el){ var r = el.getBoundingClientRect(); if (r.width && (r.right > br.right + 1 || r.left < br.left - 1)) over.push(el.className + ' ' + Math.round(r.left) + '-' + Math.round(r.right) + ' in ' + Math.round(br.left) + '-' + Math.round(br.right)); });
  });
  return { tab: currentTab, text: c ? c.innerText : '', card: card ? card.innerText.replace(/\\s+/g, ' ').trim() : '', cardText: card && card.querySelector('.smgmt-op-text') ? card.querySelector('.smgmt-op-text').innerText.trim() : '', cardCls: card ? card.className : '',
    rowShown: !!(row && row.style.display !== 'none' && row.offsetParent), cells: cells, listShown: !!(list && list.style.display !== 'none'), lines: lines,
    sheetOpen: !!(sheet && sheet.classList.contains('open')), calls: window.__calls.slice(), miss: window.__miss.slice(), opCount: window.__opCount, over: over,
    hasOpDom: !!document.querySelector('[id^="smgmt-op-"]'), view: (typeof smgmtViewMode !== 'undefined') ? smgmtViewMode : '' };
})()`;
// 年またぎの世界（12/28 20:00 に見る・見出し 12/1〜1/10）
const YEARWRAP = (() => {
  const headers = []; for (let d = 1; d <= 31; d++) headers.push('12/' + d); for (let d = 1; d <= 10; d++) headers.push('1/' + d);
  const cell = {}; headers.forEach((h) => { cell[h] = '20:00-24:00'; });
  return { now: '2026-12-28T20:00:00+09:00', shiftMgmt: { ok: true, name: '管理者', isAdmin: true, shiftData: { headers, rows: [{ name: 'はなこ', role: 'キャスト', cells: cell, pending: {} }] } }, op: { body: { ok: false, error: 'x' } } };
})();
const openMgmt = async (P, wait) => { await P.ev("switchTab('shiftmgmt'); 1"); await sleep(wait || 700); };
const goDay = async (P, md) => { await P.ev("(function(){ smgmtViewMode='day'; var i = smgmtData.headers.indexOf(" + JSON.stringify(md) + "); smgmtDayIdx = i; renderShiftMgmt(); return 1; })()"); await sleep(150); };
const goWeek = async (P) => { await P.ev("smgmtSetView('week'); 1"); await sleep(200); };

try {
  console.log('\n■ 全員シフトの開店準備（' + SIDE + '・' + path.basename(HTML) + '）');
  if (SIDE === 'before') {
    // 前の版：比べの写真だけ（開店準備は無い）
    const P = await openPage('ADMIN', 'ipadL');
    await openMgmt(P);
    const st = await P.ev(ST);
    ok(st.tab === 'shiftmgmt' && /出勤/.test(st.text) && st.opCount === 0, '前の版：全員シフトが開く・開店準備の口は呼ばない（比べの前提）', st.calls.join(' / '));
    if (SHOTS) {
      for (const sz of Object.keys(SIZES)) {
        await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await openMgmt(P);
        await goDay(P, '12/5'); await P.shot('before_day_12-5_' + sz);
        await goWeek(P); await P.shot('before_week_' + sz, true);
      }
    }
    await P.close();
    // 前の版の年またぎ（直す前の不具合の確かめ：12/28 に見た 1/1 が去年の曜日＝（木）になっていた）
    const Y = await openPage('ADMIN', 'phone', YEARWRAP);
    await openMgmt(Y); await goDay(Y, '1/1');
    const yt = await Y.ev("document.getElementById('content').innerText");
    ok(/1月1日（木）/.test(yt), '前の版：年をまたぐと 1/1 が（木）＝1日ずれていた（直す前の不具合の確かめ）', yt.slice(0, 160));
    if (SHOTS) { await Y.shot('before_yearwrap_day_1-1_phone'); await goWeek(Y); await Y.shot('before_yearwrap_week_phone', true); }
    await Y.close();
  } else {
    // 1) 口がある（本物の答え）
    {
      const P = await openPage('ADMIN', 'ipadL');
      await openMgmt(P);
      let st = await P.ev(ST);
      ok(st.tab === 'shiftmgmt' && st.calls.some((c) => c === 'GET openprep days=62') && st.calls.some((c) => c === 'GET shiftMgmt'), '管理者：全員シフトを開くと shiftMgmt と openprep（days=62）を取りに行く', st.calls.join(' / '));
      ok(st.miss.length === 0, '答えの表に無い依頼をしていない', st.miss.join(' / '));
      ok(st.view === 'day' && /開店準備（19時〜）に入れる人/.test(st.card) && st.cardText === 'はなこ🕘' && !/\d人/.test(st.card), '📋日ごと（今日 12/4）：カードは名前だけ「はなこ🕘」（「◯人」を出さない）', st.card);
      await goDay(P, '12/5'); st = await P.ev(ST);
      ok(st.cardText === 'おーなー🕘・はなこ' && !/\d人/.test(st.card) && /🕘＝開店当番/.test(st.card) && !/👑|管理者/.test(st.card), '12/5：「おーなー🕘・はなこ」（GAS の並び・当番が先）・🕘の説明だけ（答えに admin:true が来ても👑・管理者の説明を出さない）', st.card);
      ok(st.card.indexOf('おーなー') < st.card.indexOf('はなこ'), '12/5：GAS の並び（当番が先）のまま', st.card);
      await goDay(P, '12/6'); st = await P.ev(ST);
      ok(st.cardText === '休み' && /op-off/.test(st.cardCls) && !/人/.test(st.card.replace('入れる人', '')), '12/6（日）：「休み」（人数・名前を出さない）', st.card);
      await goDay(P, '12/8'); st = await P.ev(ST);
      ok(st.cardText === 'おーなー・てんちょう' && !/🕘＝|👑/.test(st.card), '12/8：答えに admin:true の2人が来ても👑を付けない（「おーなー・てんちょう」＝出す人は GAS が決める）・🕘の説明も出さない', st.card);
      await goDay(P, '12/9'); st = await P.ev(ST);
      ok(st.cardText === '⚠️ だれもいない' && /op-warn/.test(st.cardCls), '12/9：「⚠️ だれもいない」（警告の色）', st.card);
      await goDay(P, '12/13'); st = await P.ev(ST);
      ok(st.card === '', '12/13（GAS の一覧の外＝シフト表の最後の出勤日より先）：カードを出さない', st.card);
      await goDay(P, '12/3'); st = await P.ev(ST);
      ok(st.card === '', '12/3（過ぎた日）：カードを出さない', st.card);
      if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await openMgmt(P); for (const md of ['12/5', '12/6', '12/9']) { await goDay(P, md); await P.shot('after_day_' + md.replace('/', '-') + '_' + sz); } }
      await P.s('Emulation.setDeviceMetricsOverride', SIZES.ipadL);
      await goWeek(P); st = await P.ev(ST);
      ok(st.rowShown && JSON.stringify(st.cells) === JSON.stringify(['🕘準備\n（人数）', '1', '2', '休', '2', '2', '⚠️0', '⚠️0']), '🗓週表示（12/4〜12/10）：人数の下に「🕘準備（人数）」の行＝マスは数字だけ 1・2・休・2・2・⚠️0・⚠️0（👑なし）', JSON.stringify(st.cells));
      const head = await P.ev("(function(){ var td = document.querySelector('#smgmt-op-row td.smgmt-name-col'); return td.scrollWidth <= td.clientWidth + 1 ? 'ok' : ('cut ' + td.scrollWidth + '>' + td.clientWidth); })()");
      ok(head === 'ok', '🗓週表示：見出し「🕘準備（人数）」が名前の列の幅に収まる（…で切れない）', head);
      ok(st.listShown && st.lines.length === 7 && st.lines[0] === '12/4（金） はなこ🕘' && st.lines[1] === '12/5（土） おーなー🕘・はなこ' && st.lines[2] === '12/6（日） 休み' && st.lines[4] === '12/8（火） おーなー・てんちょう' && st.lines[5] === '12/9（水） ⚠️ だれもいない' && !st.lines.some((l) => /\d人|👑/.test(l)) && !/👑|管理者/.test(await P.ev("document.getElementById('smgmt-op-list').innerText")), '🗓週表示：表の下に7日の名前＝名前だけ（12/5 おーなー🕘・はなこ／12/6 休み／12/8 おーなー・てんちょう／12/9 ⚠️ だれもいない・「◯人」も👑も無い）', JSON.stringify(st.lines));
      const rowPos = await P.ev("(function(){ var t = document.querySelector('.smgmt-total-row'), r = document.getElementById('smgmt-op-row'); return t && r && t.nextElementSibling === r; })()");
      ok(rowPos === true, '🗓週表示：開店準備の行は 👥人数 のすぐ下（日の見出しの下）');
      await P.ev('smgmtNavWeek(1); 1'); await sleep(200); st = await P.ev(ST);
      ok(st.rowShown && st.cells[1] === '1' && st.cells[2] === '⚠️0' && st.cells[3] === '' && st.lines.length === 2, '🗓次の週（12/11〜）：一覧のある 12/11・12/12 だけ（12/11＝1・12/12＝⚠️0・12/13 から空）・名前の行は2つ', JSON.stringify(st.cells) + ' ' + JSON.stringify(st.lines));
      await P.ev('smgmtNavWeek(1); 1'); await sleep(200); st = await P.ev(ST);
      ok(!st.rowShown && !st.listShown, '🗓さらに次の週（一覧の外だけ）：行も名前の欄も出さない', JSON.stringify(st.cells));
      await P.ev('smgmtGoToday(); 1'); await sleep(200);
      if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await openMgmt(P); await goWeek(P); await P.shot('after_week_' + sz, true); }
      // 保存の後は取り直す（届くまでは前の答え）
      await P.s('Emulation.setDeviceMetricsOverride', SIZES.ipadL); await P.nav(); await openMgmt(P);
      const c0 = (await P.ev(ST)).opCount;
      await P.ev("openShiftEdit('はなこ','12/4','20:00-24:00'); 1"); await sleep(200);
      await P.ev("(function(){ var o = Array.prototype.filter.call(document.querySelectorAll('.smgmt-opt'), function(x){ return x.textContent.trim() === '休み'; })[0]; smgmtSelectOpt(o, 'rest'); saveShiftCell(); return 1; })()"); await sleep(600);
      st = await P.ev(ST);
      ok(st.calls.indexOf('POST writeShiftCellPortal') >= 0 && st.opCount === c0 + 1 && /開店準備/.test(st.card), '保存（はなこ 12/4 を休み）の後：開店準備を1回だけ取り直す・カードは出たまま', 'op ' + c0 + '→' + st.opCount + ' / ' + st.calls.join(' / '));
      await P.close();
    }
    // 2) 答えが遅れて届く：編集シートを開いていても閉じない（置き場だけ塗る）
    {
      const P = await openPage('ADMIN', 'ipadL', { opDelay: 2500 });
      await openMgmt(P, 400);
      let st = await P.ev(ST);
      ok(st.card === '' && st.tab === 'shiftmgmt' && /出勤/.test(st.text), '答えが届く前：全員シフトはいつもどおり出る・開店準備の欄は空（待たせない）', st.card);
      await P.ev("openShiftEdit('はなこ','12/4','20:00-24:00'); 1");
      await sleep(2800);
      st = await P.ev(ST);
      ok(st.sheetOpen && st.cardText === 'はなこ🕘', '遅れて届いた：編集シートは開いたまま・カードだけ塗られる', JSON.stringify({ open: st.sheetOpen, card: st.card }));
      await P.ev('closeShiftEdit(); 1');
      // 週表示で届く場合（横の送り位置を崩さない）
      await P.nav(); await openMgmt(P, 300); await goWeek(P); await P.ev('smgmtNavWeek(1); 1'); await sleep(100);
      const before = await P.ev('smgmtViewStart');
      await sleep(2800); st = await P.ev(ST);
      ok(st.rowShown && st.cells[1] === '1' && (await P.ev('smgmtViewStart')) === before, '週表示（次の週）で届いた：その週の行だけ塗る・週の位置は変わらない', JSON.stringify(st.cells));
      // 古い答えを捨てる：届く前にもう一度開き直した→最後の答えだけ使う（例外なし）
      await P.close();
    }
    // 3) 口が無い・エラー・形の崩れ・通信不良：欄を出さない（全員シフトはいつもどおり）
    for (const mode of ['missing', 'err', 'bad', 'net']) {
      const P = await openPage('ADMIN', 'ipadL', { mode });
      await openMgmt(P, 900);
      let st = await P.ev(ST);
      const lbl = { missing: '口が無い GAS（@1114＝キャスト一覧だけの答え）', err: 'GAS が ok:false', bad: '形の崩れ（days が配列でない）', net: '通信不良' }[mode];
      ok(st.tab === 'shiftmgmt' && /出勤/.test(st.text) && st.card === '' && !/開店準備|通信エラー/.test(st.text), lbl + '：📋日ごとは今までどおり・開店準備の欄も「通信エラー」も出さない', st.text.slice(0, 160));
      await goWeek(P); st = await P.ev(ST);
      ok(!st.rowShown && !st.listShown && !/開店準備|🕘準備/.test(st.text), lbl + '：🗓週表示に行も名前の欄も出さない', JSON.stringify(st.cells));
      if (SHOTS && mode === 'missing') for (const sz of ['phone', 'ipadL']) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await openMgmt(P, 900); await goDay(P, '12/5'); await P.shot('after_missing_day_' + sz); await goWeek(P); await P.shot('after_missing_week_' + sz, true); }
      await P.close();
    }
    // 4) 長い名前・はみ出し（スマホ 390・iPad 縦横・PC）
    {
      const P = await openPage('ADMIN', 'phone', { mode: 'long' });
      for (const sz of Object.keys(SIZES)) {
        await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await openMgmt(P);
        await goDay(P, '12/5'); let st = await P.ev(ST);
        ok(st.card.indexOf(LONG + '🕘') >= 0 && !/👑/.test(st.card) && st.over.length === 0, '長い名前（' + sz + '・12/5 日ごと）：名前は省かず折り返す・はみ出し0', st.over.join(' / '));
        if (SHOTS) await P.shot('after_long_day_12-5_' + sz, true);
        await goWeek(P); st = await P.ev(ST);
        ok(st.lines.some((l) => l.indexOf(LONG) >= 0) && st.over.length === 0, '長い名前（' + sz + '・週表示の名前の欄）：はみ出し0（ページの横スクロールなし）', st.over.join(' / '));
        // 下の固定の帯（＋派遣追加・＋体験追加）：いちばん下まで送ると名前の欄の最後の行が帯に隠れない（.smgmt-wrap の下の余白 80px）
        const hid = await P.ev("(function(){ window.scrollTo(0, document.documentElement.scrollHeight); var ls = document.querySelectorAll('#smgmt-op-list .smgmt-op-line'), last = ls[ls.length - 1], bar = document.querySelector('.smgmt-actions'); if (!last || !bar) return 'none'; var r = last.getBoundingClientRect(), b = bar.getBoundingClientRect(); window.scrollTo(0, 0); return r.bottom <= b.top + 1 ? 'ok' : ('hidden ' + Math.round(r.bottom) + '>' + Math.round(b.top)); })()");
        ok(hid === 'ok', '長い名前（' + sz + '・週表示）：いちばん下まで送ると最後の行が下の固定の帯に隠れない', hid);
        if (SHOTS) await P.shot('after_long_week_' + sz, true);
      }
      await P.close();
    }
    // 7) 古い答え：遅い古い答え → 開き直し（速い新しい答え）の順で届いても、古い答えで上書きしない（smgmtOpenPrepSeq）
    {
      const OLD = opAnswer('ok'); OLD.days.forEach((d) => { if (d.md === '12/4') { d.people = []; d.n = 0; } });
      const P = await openPage('ADMIN', 'ipadL', { opQ: [{ delay: 2500, body: OLD }, { delay: 100, body: opAnswer('ok') }] });
      await openMgmt(P, 300);
      await P.ev('loadShiftMgmt(); 1'); await sleep(600);
      let st = await P.ev(ST);
      ok(st.cardText === 'はなこ🕘', '古い答え：開き直しの速い新しい答え（12/4＝はなこ🕘）が先に出る', st.card);
      await sleep(2600); st = await P.ev(ST);
      ok(st.opCount === 2 && st.cardText === 'はなこ🕘', '古い答え：後から届いた古い答え（12/4＝⚠️ だれもいない）で上書きしない', st.card);
      await P.close();
    }
    // 8) 名前・日付・曜日に HTML を入れても効かない（esc）
    {
      const X = '<img src=x onerror="window.__xss=1">';
      const op = opAnswer('ok');
      op.days.forEach((d) => { if (d.md === '12/5') d.people.push({ name: X, open: true, admin: true }); if (d.md === '12/9') d.dow = X; });
      op.days.push({ date: '2026-12-13', md: '12/13' + X, dow: '日', off: false, n: 0, people: [] });   // 見出しと合わない md（描かない）
      const P = await openPage('ADMIN', 'ipadL', { op: { body: op } });
      await openMgmt(P);
      await goDay(P, '12/5'); let st = await P.ev(ST);
      const imgs = async () => P.ev("document.querySelectorAll('[id^=\"smgmt-op-\"] img').length");
      ok(st.card.indexOf(X) >= 0 && (await imgs()) === 0, 'HTML の名前（12/5 日ごと）：文字のまま出す・img の要素ができない', st.card);
      await goDay(P, '12/9'); await goWeek(P); st = await P.ev(ST);
      ok(st.lines.some((l) => l.indexOf(X) >= 0) && (await imgs()) === 0, 'HTML の名前・曜日（週表示の名前の欄）：文字のまま出す・img の要素ができない', JSON.stringify(st.lines));
      await sleep(300);
      ok((await P.ev('window.__xss === undefined')) === true, 'HTML を入れても onerror が動かない（window.__xss が無い）');
      await P.close();
    }
    // 9) 年をまたぐ：12/28 に見た 1/1＝金・1/2＝土（GAS の tobanMdYmd_ と同じ決まり＝今日の15日前より前の月日なら来年）
    {
      const P = await openPage('ADMIN', 'phone', YEARWRAP);
      await openMgmt(P);
      await goDay(P, '1/1'); let t = await P.ev("document.getElementById('content').innerText");
      ok(/1月1日（金）/.test(t), '年またぎ（12/28 に見る）：日ごとの 1/1 は（金）', t.slice(0, 200));
      await goDay(P, '1/2'); t = await P.ev("document.getElementById('content').innerText");
      ok(/1月2日（土）/.test(t), '年またぎ：日ごとの 1/2 は（土）', t.slice(0, 200));
      await goDay(P, '12/28'); t = await P.ev("document.getElementById('content').innerText");
      ok(/12月28日（月）/.test(t), '年またぎ：今年の 12/28 は（月）のまま', t.slice(0, 200));
      await goWeek(P);
      const w = await P.ev("(function(){ var o = {}; document.querySelectorAll('.smgmt-day-head').forEach(function(th){ var t = th.innerText.replace(/\\s+/g, ' ').trim(); o[t.split(' ')[0]] = t + '|' + th.className; }); return { o: o, label: (document.querySelector('.smgmt-month-label') || {}).innerText || '' }; })()");
      ok(/^1 金\|/.test(w.o['1'] || '') && /^2 土\|.*sat/.test(w.o['2'] || '') && /^3 日\|.*sun/.test(w.o['3'] || '') && /^28 月/.test(w.o['28'] || ''), '年またぎ：週表示の見出し 12/28（月）〜 1/1（金）・1/2（土・土曜の色）・1/3（日・日曜の色）', JSON.stringify(w.o));
      ok(/12月28日（月） 〜 1月3日（日）/.test(w.label), '年またぎ：週の範囲の文字「12月28日（月） 〜 1月3日（日）」', w.label);
      if (SHOTS) { await P.shot('after_yearwrap_week_phone', true); await goDay(P, '1/1'); await P.shot('after_yearwrap_day_1-1_phone'); }
      await P.close();
    }
    // 5) 黒服・キャスト・👤キャスト表示では出さない／取りに行かない
    for (const who of ['CAST', 'KURO']) {
      const P = await openPage(who, 'ipadL');
      await P.ev("switchTab('shiftmgmt'); 1"); await sleep(500);
      const st = await P.ev(ST);
      if (who === 'KURO') ok(st.tab === 'home' && st.opCount === 0 && !st.hasOpDom, '黒服社員：switchTab(shiftmgmt) を呼んでもホーム・openprep を取りに行かない', st.calls.join(' / '));
      else ok(st.opCount === 0, 'キャスト：openprep を取りに行かない（画面の作りで管理者だけ）', st.calls.join(' / '));
      const t = await P.ev("(function(){ var h = document.getElementById('content').innerText; return /全員シフト|開店準備/.test(h); })()");
      ok(t === false, (who === 'KURO' ? '黒服社員' : 'キャスト') + '：ホームに全員シフト・開店準備の文字が無い');
      await P.close();
    }
    {
      const P = await openPage('ADMIN', 'ipadL');
      await P.ev("setPreviewMode(true); adminChange('テスト花子'); 1"); await sleep(1500);
      await P.ev('loadShiftMgmt(); 1'); await sleep(600);
      const st = await P.ev(ST);
      ok(st.opCount === 0 && st.card === '', '管理者の👤キャスト表示中：loadShiftMgmt を呼んでも openprep を取りに行かない・出さない', st.calls.join(' / '));
      await P.close();
    }
    // 10) GAS @1117 の本物の答え（管理者なし）：画面の書き方が LINE の一覧（csnOpenPrepText_）と1文字も違わない
    {
      const lineRows = OP1117.text.split('\n').filter((l) => /^\d{1,2}\/\d{1,2}（/.test(l));   // 「12/4（金） はなこ🕘」…
      const lineOf = (md) => lineRows.filter((l) => l.indexOf(md + '（') === 0)[0];
      ok(lineRows.length === 9 && OP1117.portal.days.every((d) => d.people.every((p) => JSON.stringify(Object.keys(p)) === '["name","open"]')), '@1117 の答えの前提：9日・人の項目は name・open だけ（admin なし）', JSON.stringify(lineRows));
      const P = await openPage('ADMIN', 'ipadL', { op: { body: OP1117.portal } });
      await openMgmt(P);
      const dayBad = [];
      for (const md of ['12/4', '12/5', '12/6', '12/7', '12/8', '12/11']) {
        await goDay(P, md); const st = await P.ev(ST);
        const want = lineOf(md).replace(/^\S+ /, '');   // 日付の後ろ＝名前の部分
        if (st.cardText !== want || /\d人|👑/.test(st.card)) dayBad.push(md + ' 画面「' + st.cardText + '」 LINE「' + want + '」');
      }
      ok(dayBad.length === 0, '@1117・📋日ごと：カードの名前の部分が LINE の一覧と同じ（はなこ🕘／はなこ／休み／はなこ🕘・つきこ／⚠️ だれもいない／つきこ）', dayBad.join(' / '));
      await goDay(P, '12/5'); let st = await P.ev(ST);
      ok(!/🕘＝/.test(st.card), '@1117・12/5（🕘の人がいない日）：🕘の説明を出さない（LINE と同じ）', st.card);
      await goDay(P, '12/7'); st = await P.ev(ST);
      ok(/🕘＝開店当番に決めた人/.test(st.card), '@1117・12/7：🕘の説明は LINE と同じ「🕘＝開店当番に決めた人」', st.card);
      await goWeek(P); st = await P.ev(ST);
      ok(JSON.stringify(st.lines) === JSON.stringify(lineRows.slice(0, 7)), '@1117・🗓週表示（12/4〜12/10）：名前の欄の7行が LINE の一覧の行と1文字も違わない', JSON.stringify({ screen: st.lines, line: lineRows.slice(0, 7) }));
      ok(JSON.stringify(st.cells) === JSON.stringify(['🕘準備\n（人数）', '1', '1', '休', '2', '⚠️0', '⚠️0', '⚠️0']), '@1117・🗓週表示：人数の行＝GAS の people の数（1・1・休・2・⚠️0・⚠️0・⚠️0）', JSON.stringify(st.cells));
      const title = await P.ev("document.querySelector('#smgmt-op-list .smgmt-op-list-title').innerText");
      ok(/🕘＝開店当番に決めた人/.test(title), '@1117・週（12/4〜12/10・🕘の人がいる）：名前の欄の見出しに🕘の説明', title);
      if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.nav(); await openMgmt(P); await goDay(P, '12/7'); await P.shot('after1117_day_12-7_' + sz); await goDay(P, '12/8'); await P.shot('after1117_day_12-8_' + sz); await goWeek(P); await P.shot('after1117_week_' + sz, true); }
      await P.s('Emulation.setDeviceMetricsOverride', SIZES.ipadL); await P.nav(); await openMgmt(P); await goWeek(P);
      await P.ev('smgmtNavWeek(1); 1'); await sleep(200); st = await P.ev(ST);
      const title2 = await P.ev("(function(){ var t = document.querySelector('#smgmt-op-list .smgmt-op-list-title'); return t ? t.innerText : ''; })()");
      ok(JSON.stringify(st.lines) === JSON.stringify(lineRows.slice(7)) && !/🕘＝/.test(title2) && /開店準備/.test(title2), '@1117・次の週（12/11〜）：LINE と同じ2行（つきこ／⚠️ だれもいない）・🕘の人がいない週は説明を出さない', JSON.stringify({ lines: st.lines, title2 }));
      await P.close();
    }
    // 6) 本番の道（LIFF → Worker の /portal/rget）でも同じ口が届く
    {
      const P = await openPage('ADMIN', 'ipadL', { liff: 'ADMIN' });
      await openMgmt(P, 900);
      const st = await P.ev(ST);
      ok(st.calls.indexOf('EDGE /portal/rget') >= 0 && st.calls.indexOf('GET openprep days=62') >= 0 && st.cardText === 'はなこ🕘', '本番の道（LIFF→Worker の /portal/rget）でも openprep を取り、カードが出る', st.calls.join(' / '));
      await P.close();
    }
  }
} catch (e) {
  ok(false, '⛔途中で例外（残りは走っていない）', e && e.stack);
} finally {
  try { ws.close(); } catch (e) {}
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { try { chrome.kill('SIGKILL'); } catch (e2) {} }
  await sleep(500);
  server.close();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
}
if (pageErrors.length) { console.log('ページの例外:\n  ' + pageErrors.join('\n  ')); ok(false, 'ページの例外が0件'); }
console.log('\n' + (fail ? '\x1b[31m✘ ' + fail + ' 件が失敗\x1b[0m（成功 ' + pass + '）\n  ・' + fails.join('\n  ・') : '\x1b[32m✔ 全' + pass + '件パス\x1b[0m'));
process.exit(fail ? 1 : 0);
