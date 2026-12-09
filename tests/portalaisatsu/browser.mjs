#!/usr/bin/env node
/* ============================================================================
   👋 予約カードの「✋つきたい」→「👋あいさつに行きたい」（2026-12-10 店舗管理者決定）の画面の通し試験（本物の portal.html をヘッドレス Chrome で開く）
     node tests/portalaisatsu/browser.mjs --html <portal.html> --side after|before --out <写真のフォルダ> [--shots] [--mut '[前,後]']
   ・画面は #u=<人>（開発の入口・LIFF を通らない）で開き、GAS 宛ての fetch を偽の答えで返す。役割・名前は画面の変数に入れてから予約タブを開く。
   ⛔外へは1本も出さない：GAS（script.google.com）・Worker（portal-edge）・LINE の SDK は Chrome の側で塞ぐ（Network.setBlockedURLs）。
   ・見るもの（after）：キャスト＝他の子の予約に「👋 あいさつに行きたい」・自分の予約／退店済みには出ない・押すと理由の板（理由を選ぶまで送れない）・
     理由ありで1通だけ送る（連打・2度押し）・送信中→送信済み・取消・エラー／通信エラーで元に戻る・already。黒服・管理者・休職中には出ない。
     💺席リクエストのタブは🙋着席希望が無い（🚫NG と ✋キャスト希望の2つ・既定は✋）。🚫NG・✋キャスト希望の送る形は前の版と同じ。
   ・before＝前の版（今の本番）で同じ世界を開き、ボタンの文字・押すと prompt・💺タブの送る形を控える（比べの前提）。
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

const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'aisatsu-chrome-'));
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

/* 予約（rowIdx）：5＝他の子の担当・6＝自分（テスト花子）の同伴・7＝他の子の予約（もう送ってある）・8＝退店済み・9＝担当なし（席未定） */
const RSV = [
  { rowIdx: 5, time: '20:25', customer: '鈴木', memberId: '', pax: 2, table: '2F ボックス1', tantouCast: 'テスト雪', yoyakuCast: '', dohanCast: '', status: '確定' },
  { rowIdx: 6, time: '20:30', customer: '佐藤', memberId: '', pax: 1, table: '5F カウンター2', tantouCast: '', yoyakuCast: '', dohanCast: 'テスト 花子', status: '確定' },
  { rowIdx: 7, time: '21:00', customer: '高橋', memberId: '', pax: 1, table: '2F カウンター1', tantouCast: '', yoyakuCast: 'テスト雪', dohanCast: '', status: '確定' },
  { rowIdx: 8, time: '19:00', customer: '田中', memberId: '', pax: 1, table: '5F ボックス1', tantouCast: 'テスト雪', yoyakuCast: '', dohanCast: '', status: '退店済み' },
  { rowIdx: 9, time: '22:00', customer: '伊藤', memberId: '', pax: 3, table: '未定', tantouCast: '', yoyakuCast: '', dohanCast: '', status: '確定' }
];
function mockSource() {
  return `(function(){
    var RSV = ${JSON.stringify(RSV)};
    window.__calls = []; window.__posts = []; window.__alerts = []; window.__confirms = []; window.__prompts = [];
    window.__mode = 'ok'; window.__delay = 0; window.__confirm = true; window.__myWants = [7];
    window.alert = function(m){ window.__alerts.push(String(m)); };
    window.confirm = function(m){ window.__confirms.push(String(m)); return window.__confirm; };
    window.prompt = function(m){ window.__prompts.push(String(m)); return null; };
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
            if (mode === 'err') return res(resp({ ok: false, error: 'テストの断り' }));
            if (mode === 'already') return res(resp({ ok: true, already: true }));
            if (b.action === 'cancelCastSeatRequest') return res(resp({ ok: true, canceled: 1 }));
            return res(resp({ ok: true, ngApplied: [], rsvDate: b.rsvDate || '' }));
          }, window.__delay); });
        }
        var q = new URL(u).searchParams;
        window.__calls.push('GET ' + (q.get('tab') || '(なし)'));
        if (q.get('action') === 'portal' && q.get('tab') === 'yoyaku')
          return Promise.resolve(resp({ ok: true, name: 'テスト花子', isAdmin: false, date: q.get('date'), reservations: RSV, requests: [], casts: ['テスト花子', 'テスト雪'], myWants: window.__myWants.slice(), memberFeeMap: {} }));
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
  // ⚠️画面の式が例外でも止めない（undefined を返して控える）＝壊した版でも残りの検査が走り、総数が減らない（赤くなるのは各検査）
  const ev = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) { evErrors.push(String((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 160)); return undefined; } return r.result.value; };
  const shot = async (name) => { const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); const p = path.join(OUT, name + '.png'); fs.writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
  const tap = async (x, y) => { await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
  const close = async () => { try { await cdp('Target.closeTarget', { targetId }); } catch (e) {} };
  return { ev, shot, tap, close, s };
}
// 役割を入れて予約タブを開く（ホームの答えは読まない世界＝画面の変数に直接入れる）
const asRole = (role, o = {}) => `(function(){ try { dismissOpening(); var op = document.getElementById('opening'); if (op) op.style.display = 'none'; } catch (e) {} isAdmin = ${o.admin ? 'true' : 'false'}; staffRole = ${JSON.stringify(role)}; onLeave = ${o.leave ? 'true' : 'false'}; ghost = false;
  portalData = { name: 'テスト花子' }; staffName = 'テスト花子'; yoyakuWantBusy = {}; switchTab('yoyaku'); return 1; })()`;
const CARDS = `(function(){ return Array.prototype.map.call(document.querySelectorAll('#content .yoyaku-card'), function(c){
  var m = /(\\d{1,2}:\\d{2})/.exec(c.innerText); var b = c.querySelector('.yc-want');
  return { time: m ? m[1] : '', btn: b ? b.innerText.trim() : null, dis: b ? b.disabled : null }; }); })()`;
const btnOf = (cards, time) => (cards.filter((c) => c.time === time)[0] || {}).btn;
const SHEET = `(function(){ var o = document.getElementById('aisatsu-overlay'); var sb = document.getElementById('aisatsu-send');
  return { shown: !!(o && o.classList.contains('show') && getComputedStyle(o).display !== 'none'), text: o ? o.innerText : '',
    opts: o ? Array.prototype.map.call(o.querySelectorAll('.ais-opt'), function(b){ return b.innerText.trim(); }) : [],
    chosen: o ? Array.prototype.map.call(o.querySelectorAll('.ais-opt.chosen'), function(b){ return b.getAttribute('data-k'); }) : [],
    send: sb ? { dis: sb.disabled, t: sb.innerText.trim() } : null, pick: (typeof aisatsuPick !== 'undefined' && aisatsuPick) ? { r: aisatsuPick.rowIdx, k: aisatsuPick.reason } : null }; })()`;
const W = `(function(){ try { return { posts: window.__posts.slice(), alerts: window.__alerts.slice(), confirms: window.__confirms.slice(), prompts: window.__prompts.slice(), busy: JSON.stringify(yoyakuWantBusy) }; } catch (e) { return { posts: [], alerts: [], confirms: [], prompts: [], busy: '?' }; } })()`;
const clickCard = (time) => `(function(){ var c = Array.prototype.filter.call(document.querySelectorAll('#content .yoyaku-card'), function(c){ return c.innerText.indexOf(${JSON.stringify(time)}) >= 0; })[0];
  var b = c && c.querySelector('.yc-want'); if (!b) return 'nobtn'; b.click(); return 'ok'; })()`;
const rectCard = (time) => `(function(){ var c = Array.prototype.filter.call(document.querySelectorAll('#content .yoyaku-card'), function(c){ return c.innerText.indexOf(${JSON.stringify(time)}) >= 0; })[0];
  var b = c && c.querySelector('.yc-want'); if (!b) return null; b.scrollIntoView({ block: 'end' }); var r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, w: r.width }; })()`;
const reset = `(function(){ window.__posts = []; window.__alerts = []; window.__confirms = []; window.__prompts = []; window.__mode = 'ok'; window.__delay = 0; window.__confirm = true; return 1; })()`;

const results = {};
try {
  console.log('\n■ 画面の通し試験（' + SIDE + '・' + path.basename(HTML) + (MUT ? '・壊し' : '') + '）');
  const P = await openPage('phone');
  await P.ev(asRole('キャスト')); await sleep(500);
  let cards = await P.ev(CARDS);
  results.cards = cards;
  if (SIDE === 'before') {
    ok(btnOf(cards, '20:25') === '✋ このお客様につきたい' && btnOf(cards, '21:00') === '✋ つきたい 送信済み（タップで取消）', '前の版：ボタンは「✋ このお客様につきたい」／送信済みは「✋ つきたい 送信済み」（比べの前提）', JSON.stringify(cards));
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(asRole('キャスト')); await sleep(500); await P.shot('before_yoyaku_' + sz); }
    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone); await P.ev(asRole('キャスト')); await sleep(400);
    await P.ev(reset); await P.ev(clickCard('20:25')); await sleep(200);
    let w = await P.ev(W);
    ok(w.prompts.length === 1 && /につきたい/.test(w.prompts[0]) && w.posts.length === 0, '前の版：押すと prompt（一言・任意）＝理由は聞かない（prompt を閉じたので送らない）', JSON.stringify(w));
  } else {
    ok(btnOf(cards, '20:25') === '👋 あいさつに行きたい' && btnOf(cards, '22:00') === '👋 あいさつに行きたい', 'キャスト：他の子の予約・担当なしの予約に「👋 あいさつに行きたい」', JSON.stringify(cards));
    ok(btnOf(cards, '21:00') === '👋 あいさつ 送信済み（タップで取消）', 'もう送ってある予約は「👋 あいさつ 送信済み（タップで取消）」', JSON.stringify(cards));
    ok(btnOf(cards, '20:30') === null && btnOf(cards, '19:00') === null, '自分の同伴の予約（空白入りの名前でも）・退店済みの予約には出ない', JSON.stringify(cards));
    const txt = await P.ev("document.getElementById('content').innerText");
    ok(!/つきたい|✋/.test(txt), '予約タブに「つきたい」「✋」の文字が残っていない', (txt.match(/.{0,20}(つきたい|✋).{0,20}/) || [''])[0]);
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(asRole('キャスト')); await sleep(500); await P.shot('after_yoyaku_' + sz); }
    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone); await P.ev(asRole('キャスト')); await sleep(400);

    // 押すと理由の板
    await P.ev(reset); await P.ev(clickCard('20:25')); await sleep(60);
    let sh = await P.ev(SHEET); let w = await P.ev(W);
    ok(sh.shown && w.posts.length === 0 && w.prompts.length === 0, '押すと理由の板が出る（まだ送らない・prompt は出ない）', JSON.stringify({ sh, w }));
    ok(JSON.stringify(sh.opts) === JSON.stringify(['📱 連絡先を交換している', '🪑 前に席についたことがある', '🤝 知り合い']), '理由は3つ（連絡先を交換している／前に席についたことがある／知り合い）', JSON.stringify(sh.opts));
    ok((sh.send || {}).dis === true && (sh.send || {}).t === '理由を選んでください', '理由を選ぶまで送るボタンは押せない（「理由を選んでください」）', JSON.stringify(sh.send));
    ok(/20:25 鈴木様/.test(sh.text) && /行けるかどうかは当日、黒服が決めます/.test(sh.text) && !/ボス/.test(sh.text), '板に予約（20:25 鈴木様）・「行けるかどうかは当日、黒服が決めます」・「ボス」の文字なし', sh.text);
    await P.ev("aisatsuChoose_('contact'); 1"); sh = await P.ev(SHEET);
    ok(sh.chosen.length === 0 && (sh.send || {}).dis === true, '開いてすぐ（0.4秒の前）の押しは効かない＝2度押しで勝手に選ばれない', JSON.stringify(sh));
    await sleep(450);
    await P.ev("aisatsuSend_(); var e = document.getElementById('aisatsu-send'); if (e) e.click(); 1"); await sleep(100);
    w = await P.ev(W); sh = await P.ev(SHEET);
    const shownAfterNoReason = !!(sh && sh.shown);
    if (!shownAfterNoReason) { await P.ev(reset); await P.ev(clickCard('20:25')); await sleep(450); } // 壊した版で板が閉じていたら開き直す（残りの検査を走らせる）
    ok(w.posts.length === 0 && shownAfterNoReason && w.alerts.some((a) => /理由を選んで/.test(a)), '理由なしで送ろうとしても送らない（板は開いたまま・「理由を選んで」）', JSON.stringify(w));
    if (SHOTS) await P.shot('after_sheet_phone');
    await P.ev("aisatsuChoose_('seated'); var c = document.getElementById('aisatsu-comment'); if (c) c.value = '  前回のお礼を伝えたい  '; 1"); sh = await P.ev(SHEET);
    ok(JSON.stringify(sh.chosen) === '["seated"]' && (sh.send || {}).dis === false && (sh.send || {}).t === '黒服に伝える', '理由を選ぶと送れる（選んだ1つだけ印・「黒服に伝える」）', JSON.stringify(sh));
    if (SHOTS) await P.shot('after_sheet_chosen_phone');
    // 連打：送るボタンを5回（1回目で板が閉じる＝残りは外れたボタン）＋送信中にカードのボタン
    await P.ev("window.__delay = 700; var sb = document.getElementById('aisatsu-send'); for (var i = 0; sb && i < 5; i++) sb.click(); 1"); await sleep(120);
    cards = await P.ev(CARDS); sh = await P.ev(SHEET);
    ok(btnOf(cards, '20:25') === '送信中…' && (cards.filter((c) => c.time === '20:25')[0] || {}).dis === true && !sh.shown, '送っている間はカードが「送信中…」（押せない）・板は閉じる', JSON.stringify({ cards, sh }));
    if (SHOTS) await P.shot('after_sending_phone');
    await P.ev(clickCard('20:25')); await sleep(60); sh = await P.ev(SHEET);
    ok(!sh.shown, '送信中にカードを押しても板は開かない');
    await sleep(900);
    w = await P.ev(W); cards = await P.ev(CARDS);
    ok(w.posts.length === 1, '連打しても送るのは1通（' + w.posts.length + '）', JSON.stringify(w.posts));
    const p0 = (w.posts || [])[0] || {};
    ok(p0.action === 'sendCastSeatRequest' && p0.type === '希望' && p0.storeWide === false && p0.aisatsu === 'seated' && p0.comment === '前回のお礼を伝えたい' && /^\d{4}-\d{2}-\d{2}$/.test(p0.rsvDate || ''), '送る形：sendCastSeatRequest・種別 希望・aisatsu＝理由のキー・一言は前後の空白を落とす・rsvDate', JSON.stringify(p0));
    ok(JSON.stringify(p0.targets) === JSON.stringify([{ rowIdx: 5, time: '20:25', customer: '鈴木', table: '2F ボックス1' }]), '対象はその予約1件', JSON.stringify(p0.targets));
    ok(btnOf(cards, '20:25') === '👋 あいさつ 送信済み（タップで取消）' && w.busy === '{}' && w.alerts.some((a) => /^黒服に伝えました/.test(a)), '送れた：「👋 あいさつ 送信済み」・送信中を外す・「黒服に伝えました」', JSON.stringify({ cards, w }));
    if (SHOTS) await P.shot('after_sent_phone');
    // 取消
    await P.ev(reset); await P.ev(clickCard('20:25')); await sleep(300); w = await P.ev(W); cards = await P.ev(CARDS);
    ok(w.confirms.length === 1 && /「20:25 鈴木様へのあいさつ」を取り消します/.test(w.confirms[0]) && w.posts.length === 1 && w.posts[0].action === 'cancelCastSeatRequest' && w.posts[0].rowIdx === 5,
      '取消：「…へのあいさつ」を取り消します → cancelCastSeatRequest（予約の行5）', JSON.stringify(w));
    ok(btnOf(cards, '20:25') === '👋 あいさつに行きたい' && w.busy === '{}', '取り消すと「👋 あいさつに行きたい」に戻る', JSON.stringify(cards));
    await P.ev(reset); await P.ev("window.__confirm = false; 1"); await P.ev(clickCard('21:00')); await sleep(200); w = await P.ev(W);
    ok(w.confirms.length === 1 && w.posts.length === 0, '取消の確認で「キャンセル」＝送らない');
    // エラー応答・通信エラー・already で連打の止めが外れる
    const sendOnce = async (mode, time) => { await P.ev(reset); await P.ev("aisatsuClose_(); yoyakuWantBusy = {}; renderYoyaku(); window.__mode = " + JSON.stringify(mode) + "; window.__delay = 50; 1"); await P.ev(clickCard(time)); await sleep(450); await P.ev("aisatsuChoose_('contact'); var e = document.getElementById('aisatsu-send'); if (e) e.click(); 1"); await sleep(400); return { w: await P.ev(W), cards: await P.ev(CARDS) }; };
    let x = await sendOnce('err', '22:00');
    ok(x.w.posts.length === 1 && x.w.alerts.indexOf('エラー: テストの断り') >= 0 && btnOf(x.cards, '22:00') === '👋 あいさつに行きたい' && x.w.busy === '{}', 'サーバの断り＝「エラー: …」・ボタンは元に戻る（送信中のまま固まらない）', JSON.stringify(x));
    x = await sendOnce('net', '22:00');
    ok(x.w.posts.length === 1 && x.w.alerts.indexOf('通信エラー') >= 0 && btnOf(x.cards, '22:00') === '👋 あいさつに行きたい' && x.w.busy === '{}', '通信エラー＝「通信エラー」・ボタンは元に戻る', JSON.stringify(x));
    x = await sendOnce('already', '22:00');
    ok(x.w.alerts.some((a) => /もう黒服に伝えてあります/.test(a)) && btnOf(x.cards, '22:00') === '👋 あいさつ 送信済み（タップで取消）', 'サーバが「もう送ってある」＝送信済みにして「もう黒服に伝えてあります」', JSON.stringify(x));
    // やめる・外側を押す
    await P.ev(reset); await P.ev(asRole('キャスト')); await sleep(400);
    await P.ev(clickCard('20:25')); await sleep(450); await P.ev("var q = Array.prototype.filter.call(document.querySelectorAll('#aisatsu-overlay button'), function(b){ return b.innerText.trim() === 'やめる'; })[0]; if (q) q.click(); 1");
    sh = await P.ev(SHEET); w = await P.ev(W);
    ok(!sh.shown && !sh.pick && w.posts.length === 0, '「やめる」＝板を閉じる・送らない');
    await P.ev(clickCard('20:25')); await sleep(450); await P.tap(195, 40); await sleep(150); sh = await P.ev(SHEET); w = await P.ev(W);
    ok(!sh.shown && w.posts.length === 0, '板の外側（上の暗い所）を押す＝閉じる・送らない');
    // 本物の2度押し（同じ場所を続けて押す＝2度目は板の上に当たる）
    const rc = await P.ev(rectCard('22:00')); await sleep(200);
    const rc2 = await P.ev(rectCard('22:00'));
    if (rc2) { await P.tap(rc2.x, rc2.y); await P.tap(rc2.x, rc2.y); } await sleep(120);
    sh = await P.ev(SHEET); w = await P.ev(W);
    ok(sh.shown && sh.pick && sh.pick.r === 9 && sh.pick.k === '' && sh.chosen.length === 0 && w.posts.length === 0, 'カードのボタンを2度押し（' + (rc2 ? Math.round(rc2.x) + ',' + Math.round(rc2.y) : '位置なし') + '）＝板は開くが理由は選ばれていない・送らない', JSON.stringify({ rc, sh, w }));
    await P.ev('aisatsuClose_(); yoyakuWantBusy = {}; 1');
    // 役割
    for (const [role, o, label] of [['黒服社員', {}, '黒服社員'], ['黒服バイト', {}, '黒服バイト'], ['管理者', { admin: true }, '管理者'], ['キャスト', { leave: true }, '休職中のキャスト']]) {
      await P.ev(asRole(role, o)); await sleep(400); cards = await P.ev(CARDS);
      ok(cards.length > 0 ? cards.every((c) => c.btn === null) : o.leave === true, label + '：あいさつのボタンは出ない', JSON.stringify(cards));
    }
    await P.ev(asRole('体験')); await sleep(400); cards = await P.ev(CARDS);
    ok(btnOf(cards, '20:25') === '👋 あいさつに行きたい', '体験：出る（キャストと同じ）', JSON.stringify(cards));
    if (SHOTS) for (const sz of ['ipadL', 'ipadP']) { // iPad の大きさでも板を撮る（検査は数えない）
      await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(asRole('キャスト')); await sleep(500);
      await P.ev(clickCard('20:25')); await sleep(450); await P.ev("aisatsuChoose_('contact'); 1"); await sleep(150); await P.shot('after_sheet_chosen_' + sz); await P.ev('aisatsuClose_(); 1');
    }
    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
  }
  // 💺席リクエストのタブ：after＝🙋着席希望が無い（🚫NG と ✋キャスト希望の2つ・既定は✋）／before＝🙋が既定。🚫NG・✋キャスト希望の送る形は両方の版で同じ
  const ST = "(function(){ var c = document.getElementById('content'); var f = c.querySelector('.req-filter'); return { t: c.innerText, btns: f ? Array.prototype.map.call(f.querySelectorAll('.req-filter-btn'), function(b){ return b.innerText.trim(); }) : [], act: Array.prototype.map.call(c.querySelectorAll('.req-filter-btn.active'), function(b){ return b.innerText.trim(); }) }; })()";
  const openSeat = async () => { await P.ev(asRole('キャスト')); await sleep(300); await P.ev(reset); await P.ev("switchTab('seatreq'); 1"); await sleep(500); return (await P.ev(ST)) || { t: '', btns: [], act: [] }; };
  let st = await openSeat();
  results.seatreqTab = { btns: st.btns, act: st.act };
  if (SIDE === 'before') {
    ok(/🙋 着席希望/.test(st.t) && st.act.indexOf('🙋 着席希望') >= 0, '前の版：💺タブに🙋着席希望が出ていて既定（比べの前提）', JSON.stringify(st.act));
  } else {
    ok(JSON.stringify(st.btns) === JSON.stringify(['🚫 NG', '✋ キャスト希望']) && !/着席希望/.test(st.t) && !/setSeatReqType\('希望'\)/.test(await P.ev("document.getElementById('content').innerHTML") || ''), '💺タブ：選べるのは🚫NG と ✋キャスト希望の2つだけ（🙋着席希望は無い）', JSON.stringify(st.btns));
    ok(JSON.stringify(st.act) === JSON.stringify(['✋ キャスト希望']) && /対象の予約を選択/.test(st.t) && /予約のカードの「👋 あいさつに行きたい」から送れます/.test(st.t) && /📣 黒服に送信/.test(st.t), '💺タブ：開いたときの既定は✋キャスト希望・予約を選ぶ形・あいさつはカードからと案内', JSON.stringify([st.act, st.t.slice(0, 120)]));
  }
  if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await openSeat(); await P.shot(SIDE + '_seatreq_' + sz); }
  await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
  const TG5 = [{ rowIdx: 5, time: '20:25', customer: '鈴木', table: '2F ボックス1' }];
  const form = (p) => p ? { action: p.action, type: p.type, targets: p.targets, storeWide: p.storeWide, comment: p.comment, rsvDate: 'rsvDate' in p, aisatsu: 'aisatsu' in p } : null;
  const want = (type, storeWide, targets) => ({ action: 'sendCastSeatRequest', type, targets, storeWide, comment: '早めに', rsvDate: false, aisatsu: false });
  const sendSeat = async (prep) => { await openSeat(); await P.ev(prep + "; 1"); await sleep(150); await P.ev("var c = document.getElementById('seatreq-comment'); if (c) c.value = '早めに'; submitSeatRequest(); 1"); await sleep(300); return (await P.ev(W)) || { posts: [], confirms: [] }; };
  results.seatreqPosts = {};
  let w2 = await sendSeat("setSeatReqType('キャスト希望'); toggleSeatReqRsv(5)");
  results.seatreqPosts.cast = form(w2.posts[0]);
  ok(w2.posts.length === 1 && JSON.stringify(form(w2.posts[0])) === JSON.stringify(want('キャスト希望', false, TG5)) && /^✋ キャスト希望：/.test(w2.confirms[0] || ''), '✋キャスト希望の送る形（種別・対象・コメント・rsvDate なし）は今までどおり', JSON.stringify([w2.posts, w2.confirms]));
  w2 = await sendSeat("setSeatReqType('NG'); setSeatReqMode('rsv'); toggleSeatReqRsv(5)");
  results.seatreqPosts.ng = form(w2.posts[0]);
  ok(w2.posts.length === 1 && JSON.stringify(form(w2.posts[0])) === JSON.stringify(want('NG', false, TG5)) && /^🚫 NG：/.test(w2.confirms[0] || ''), '🚫NG（予約から）の送る形は今までどおり', JSON.stringify([w2.posts, w2.confirms]));
  w2 = await sendSeat("setSeatReqType('NG'); setSeatReqMode('store')");
  results.seatreqPosts.ngStore = form(w2.posts[0]);
  ok(w2.posts.length === 1 && JSON.stringify(form(w2.posts[0])) === JSON.stringify(want('NG', true, [])) && /^🚫 NG：店全体/.test(w2.confirms[0] || ''), '🚫NG（店全体へ）の送る形は今までどおり', JSON.stringify([w2.posts, w2.confirms]));
  await P.ev("setSeatReqMode('rsv'); 1");
  await P.close();
} catch (e) {
  ok(false, '⛔途中で例外（残りは走っていない）', e && e.stack);
} finally {
  try { ws.close(); } catch (e) {}
  try { process.kill(-chrome.pid, 'SIGKILL'); } catch (e) { try { chrome.kill('SIGKILL'); } catch (e2) {} }
  await sleep(500);
  server.close();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {}
}
ok(pageErrors.length === 0, 'ページの例外なし', pageErrors.join(' / '));
ok(evErrors.length === 0, '試験の操作で画面の式が例外にならない（壊した版では赤になりうる）', evErrors.join(' / '));
fs.writeFileSync(path.join(OUT, SIDE + '_results.json'), JSON.stringify(results, null, 1));
console.log('\n' + (fail ? '\x1b[31m✘ ' + fail + ' 件が失敗\x1b[0m（成功 ' + pass + '）\n  ・' + fails.join('\n  ・') : '\x1b[32m✔ 全' + pass + '件パス\x1b[0m'));
console.log('TOTAL=' + (pass + fail) + ' FAIL=' + fail);
process.exit(fail ? 1 : 0);
