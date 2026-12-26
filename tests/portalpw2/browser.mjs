#!/usr/bin/env node
/* ============================================================================
   ⚡PW2 2026-12-27 第2弾 段1a：給与の受領確認・シフトの提出の画面の通し試験と写真（本物の portal.html をヘッドレス Chrome で開く・土台は tests/portalw/browser.mjs）。
     node tests/portalpw2/browser.mjs --html <portal.html> --side after|before --out <写真のフォルダ> [--shots]
   ・GAS 宛ての fetch は偽の答え（外へは1本も出さない）。Worker の先に受け付けた答え（edge:true）・確かめられない答え（edge_unknown）も偽物で返す。
   ・見るもの（after）：送る本文に cid・受け付けで「送信しました」・受領確認状況「送信済み（反映中）」の見え方（色・大きさは前の版の「送信済み・未確認」と同じ枠）・
     edge_unknown は文を出して同じ cid で押し直せる・受け付けた後の次の頼みは新しい cid・シフトは出した日が全部「承認待ち」・押し直しの cid。
   ・before＝前の版（今の本番）で同じ世界を開いて撮る（比べの前提）。--shots で スマホ（390×844・DPR3）・iPad 横・iPad 縦。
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
    window.__calls = []; window.__posts = []; window.__alerts = [];
    window.__ans = { sendPayrollReceipt: { ok: true }, submitShift: { ok: true, autoApproved: [], closedSkipped: [] } };
    window.__stats = null;
    window.alert = function(m){ window.__alerts.push(String(m)); };
    window.confirm = function(){ return true; };
    function resp(o, st){ return new Response(JSON.stringify(o), { status: st || 200, headers: { 'content-type': 'application/json' } }); }
    window.fetch = function(input, init){
      var u = String(input && input.url || input);
      if (u.indexOf('script.google.com') >= 0) {
        if (init && init.method === 'POST') { var b = JSON.parse(init.body); window.__posts.push(b); return Promise.resolve(resp(window.__ans[b.action] || { ok: false, error: 'x' })); }
        var q = new URL(u).searchParams; window.__calls.push('GAS ' + (q.get('tab') || ''));
        if (q.get('tab') === 'stats' && window.__stats) return Promise.resolve(resp(window.__stats));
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
  return { ev, shot, s };
}
const M = '2026/11';
const PD = (rcpt) => ({ ok: true, name: 'テスト花子', viewAs: 'テスト花子', isAdmin: false, months: [M], sales: { [M]: { '残り支給額': '¥100,000', '総支給額': '¥120,000' } }, pay: {}, hairTotals: {}, payPublished: { [M]: true }, payReceipt: rcpt });
const openPay = (rcpt) => `(function(){ try { dismissOpening(); var op = document.getElementById('opening'); if (op) op.style.display = 'none'; } catch (e) {}
  isAdmin = false; staffRole = 'キャスト'; onLeave = false; ghost = false; adminViewAs = ''; staffName = 'テスト花子';
  portalData = Object.assign({ name: 'テスト花子', seats: [], reservations: [], vacancy: null }, ${JSON.stringify(PD(rcpt))});
  window.__stats = ${JSON.stringify(PD(rcpt))};
  statsSubTab = 'pay'; currentMonth = '${M}'; try { switchTab('stats'); } catch (e) {} try { renderPay(); } catch (e) {} return 1; })()`;
const RC = `(function(){ var el = Array.prototype.filter.call(document.querySelectorAll('div'), function(d){ return d.textContent === '受領確認状況'; })[0];
  if (!el) return null; var v = el.nextElementSibling; var cs = getComputedStyle(v); var r = v.getBoundingClientRect();
  return { text: v.textContent, color: cs.color, size: cs.fontSize, h: Math.round(r.height), w: Math.round(r.width) }; })()`;

try {
  console.log('\n■ 給与の受領確認（' + SIDE + '）');
  const P = await openPage('phone');
  const state = SIDE === 'after' ? '送信済み（反映中）' : '送信済み・未確認';
  await P.ev(openPay({ [M]: state })); await sleep(700);
  const rc = await P.ev(RC);
  ok(rc && rc.text === state, '受領確認状況に「' + state + '」', JSON.stringify(rc));
  ok(rc && rc.size === '13px' && rc.h <= 20, '1行に収まる（13px）', JSON.stringify(rc));
  if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(openPay({ [M]: state })); await sleep(700); await P.shot(SIDE + '_pay_' + sz); }
  await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
  await P.ev(openPay({})); await sleep(500);
  if (SIDE === 'after') {
    await P.ev(`window.__ans.sendPayrollReceipt = { ok: true, edge: true, pending: true, dup: false, cid: 'x' }; window.__stats.payReceipt = { '${M}': '送信済み（反映中）' }; window.__posts = []; window.__alerts = []; sendPayrollReceipt('${M}', '現金'); 1`); await sleep(900);
    const st = await P.ev(`({ posts: window.__posts, alerts: window.__alerts })`);
    const b = st.posts[0] || {};
    ok(b.action === 'sendPayrollReceipt' && /^pw[a-z0-9]{8,62}$/.test(b.cid || '') && b.amount === 100000 && b.method === '現金' && b.month === M, '本文に cid（ほかは前と同じ）', JSON.stringify(b));
    ok(st.alerts[0] === '送信しました', '受け付けで「送信しました」', JSON.stringify(st.alerts));
    const rc2 = await P.ev(RC);
    ok(rc2 && rc2.text === '送信済み（反映中）', '取り直した給与明細で「送信済み（反映中）」', JSON.stringify(rc2));
    // edge_unknown → 文を出す → 同じ中身で押し直すと同じ cid
    await P.ev(`window.__ans.sendPayrollReceipt = { ok: false, error: 'edge_unknown', message: '通信が不安定で、受け付けられたか確かめられませんでした。もう一度押してください（二重に届くことはありません）', cid: 'x' }; window.__posts = []; window.__alerts = []; sendPayrollReceipt('${M}', '銀行振込'); 1`); await sleep(500);
    await P.ev(`sendPayrollReceipt('${M}', '銀行振込'); 1`); await sleep(500);
    const st2 = await P.ev(`({ posts: window.__posts, alerts: window.__alerts })`);
    ok(/通信が不安定/.test(st2.alerts[0] || ''), '確かめられない＝文を出す（エラー: edge_unknown と出さない）', JSON.stringify(st2.alerts));
    ok(st2.posts.length === 2 && st2.posts[0].cid === st2.posts[1].cid && st2.posts[0].cid !== b.cid, '押し直しは同じ cid・受け付けた後の頼みは新しい cid', JSON.stringify(st2.posts.map((x) => x.cid)));
    // シフトの提出
    console.log('\n■ シフトの提出（after）');
    await P.ev(`(function(){ portalData = Object.assign({}, portalData, { shifts: {}, confirmedShifts: [] }); pendingShifts = {}; switchTab('shift'); return 1; })()`); await sleep(800);
    await P.ev(`(function(){ shiftSelections = { '12/30': '20:00', '12/31': '欠勤' }; shiftRoles = {}; shiftCan = {}; shiftCanTouched = {}; updateSubmitBar(); window.__posts = []; window.__alerts = [];
      window.__ans.submitShift = { ok: true, edge: true, pending: true, dup: false, cid: 'y' }; doSubmit(); return 1; })()`); await sleep(800);
    const ss = await P.ev(`({ posts: window.__posts, pend: pendingShifts, shifts: (portalData && portalData.shifts) || {}, btn: document.getElementById('submit-btn').textContent, alerts: window.__alerts })`);
    const sb = ss.posts[0] || {};
    ok(sb.action === 'submitShift' && /^pw/.test(sb.cid || '') && sb.shifts.length === 2, '本文に cid・日はそのまま', JSON.stringify(sb));
    ok(ss.pend['12/30'] === '20:00' && ss.pend['12/31'] === '欠勤' && !ss.shifts['12/30'], '出した日は全部「承認待ち」（自動承認は読み直しで）', JSON.stringify(ss));
    ok(/提出しました/.test(ss.btn) && ss.alerts.length === 0, '「✓ 提出しました」・知らせの箱は出ない', JSON.stringify(ss));
    if (SHOTS) { await sleep(200); await P.shot('after_shift_submitted_phone'); }
    await sleep(2200);
    await P.ev(`(function(){ shiftSelections = { '1/3': '21:00' }; updateSubmitBar(); window.__posts = []; window.__alerts = [];
      window.__ans.submitShift = { ok: false, error: 'edge_unknown', message: '通信が不安定で、受け付けられたか確かめられませんでした。もう一度押してください（二重に届くことはありません）' }; doSubmit(); return 1; })()`); await sleep(600);
    await P.ev(`doSubmit(); 1`); await sleep(600);
    const s2 = await P.ev(`({ posts: window.__posts, alerts: window.__alerts, btn: document.getElementById('submit-btn').textContent, dis: document.getElementById('submit-btn').disabled })`);
    ok(/通信が不安定/.test(s2.alerts[0] || '') && !s2.dis && /提出する/.test(s2.btn), '確かめられない＝文を出してボタンを戻す', JSON.stringify(s2));
    ok(s2.posts.length === 2 && s2.posts[0].cid === s2.posts[1].cid && s2.posts[0].cid !== sb.cid, '押し直しは同じ cid', JSON.stringify(s2.posts.map((x) => x.cid)));
    // qa B：受領確認が確かめられないまま → シフトを出した（上） → 受領確認を押し直す＝同じ cid（種類ごとの置き場）
    await P.ev(`(function(){ window.__posts = []; window.__alerts = []; sendPayrollReceipt('${M}', '銀行振込'); return 1; })()`); await sleep(500);
    const s2p = await P.ev(`({ posts: window.__posts })`);
    ok(s2p.posts.length === 1 && s2p.posts[0].cid === st2.posts[0].cid && s2p.posts[0].cid !== s2.posts[0].cid, 'シフトを出した後でも、受領確認の押し直しは同じ cid', JSON.stringify([st2.posts[0].cid, s2p.posts.map((x) => x.cid), s2.posts[0].cid]));
    await P.ev(`(function(){ shiftSelections = { '1/3': '21:00' }; updateSubmitBar(); window.__posts = []; doSubmit(); return 1; })()`); await sleep(600);
    const s2s = await P.ev(`({ posts: window.__posts })`);
    ok(s2s.posts.length === 1 && s2s.posts[0].cid === s2.posts[0].cid, '受領確認を挟んでも、シフトの押し直しは同じ cid', JSON.stringify([s2.posts[0].cid, s2s.posts.map((x) => x.cid)]));
    // GAS へ回った時の答え（今まで）も同じ動き
    await P.ev(`(function(){ shiftSelections = { '1/4': '21:00', '1/5': '20:00' }; updateSubmitBar(); window.__posts = []; pendingShifts = {};
      window.__ans.submitShift = { ok: true, autoApproved: ['1/4'], closedSkipped: ['1/5（店休日）'] }; doSubmit(); return 1; })()`); await sleep(800);
    const s3 = await P.ev(`({ pend: pendingShifts, shifts: portalData.shifts, alerts: window.__alerts })`);
    ok(s3.shifts['1/4'] === '21:00' && !s3.pend['1/5'] && /店休日/.test(s3.alerts.slice(-1)[0] || ''), 'GAS の答え（自動承認・店休日）は今までどおり', JSON.stringify(s3));
  } else {
    ok(true, '前の版（比べの写真だけ）');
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
