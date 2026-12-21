#!/usr/bin/env node
/* ============================================================================
   🎍NENMATSU1221 年末年始 もしもの出勤 の画面の通し試験と写真（本物の portal.html をヘッドレス Chrome で開く）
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

const prof = fs.mkdtempSync(path.join(arg('tmp', os.tmpdir()), 'nen-chrome-'));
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
    window.__calls = []; window.__saves = [];
    window.__nen = null; window.__list = null;
    window.alert = function(){};
    function resp(o, st){ return new Response(JSON.stringify(o), { status: st || 200, headers: { 'content-type': 'application/json' } }); }
    window.fetch = function(input, init){
      var u = String(input && input.url || input);
      if (u.indexOf('/portal/nenmatsu') >= 0) {
        var path = u.slice(u.indexOf('/portal/'));
        window.__calls.push(path);
        if (path === '/portal/nenmatsu') return Promise.resolve(window.__nen ? resp({ ok: true, data: window.__nen }) : resp({ ok: false, error: 'x' }, 403));
        if (path === '/portal/nenmatsu/list') return Promise.resolve(resp({ ok: true, data: window.__list }));
        if (path === '/portal/nenmatsu/save') {
          var b = JSON.parse(init.body); window.__saves.push(b);
          var d = JSON.parse(JSON.stringify(window.__nen)); Object.keys(b.days).forEach(function(k){ if (b.days[k].a) d.mine[k] = b.days[k]; else delete d.mine[k]; });
          window.__nen = d; return Promise.resolve(resp({ ok: true, dup: false, data: d }));
        }
      }
      if (u.indexOf('script.google.com') >= 0) { window.__calls.push('GAS'); return Promise.resolve(resp({ ok: false, error: 'テストの世界では読まない' })); }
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
const DAYS = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06'];
const PAGE = (o) => Object.assign({ period: 'nenmatsu2026', title: '年末年始 もしもの出勤', from: DAYS[0], to: DAYS[10], days: DAYS, open: true, canAnswer: true, canList: false, mine: {}, noteMax: 40 }, o || {});
const P_ = (n, k) => ({ name: n, kind: k || 'cast' });
const LIST = { people: 17, answered: 6, days: DAYS.map((d, i) => ({ day: d,
  ok: i % 3 === 0 ? [P_('架空みれい'), P_('架空くろ', 'kuro'), P_('架空とても長い名前のキャスト')] : [P_('架空さく')],
  maybe: i % 2 ? [P_('架空あや', 'cast'), P_('架空ばいと', 'kuro')].map((x) => Object.assign(x, { note: '21時から・終電まで' })) : [],
  no: [P_('架空うた'), P_('架空えま')], none: [P_('架空いく'), P_('架空なな'), P_('架空りん'), P_('架空ゆう'), P_('架空もも')] })) };
// ホームを開く（ホームの答えは読まない世界＝画面の変数に直接入れる）。nen＝/portal/nenmatsu の偽の答え（null＝断る）
const home = (role, nen, o = {}) => `(function(){ try { dismissOpening(); var op = document.getElementById('opening'); if (op) op.style.display = 'none'; } catch (e) {}
  window.__nen = ${JSON.stringify(nen)}; window.__list = ${JSON.stringify(LIST)};
  try { _nen = null; _nenReq = null; nenClose_(); } catch (e) {}
  try { edgeReady_ = function(){ _edgeTok = 'tok'; return Promise.resolve(true); }; } catch (e) {}
  isAdmin = ${o.admin ? 'true' : 'false'}; staffRole = ${JSON.stringify(role)}; onLeave = false; ghost = false; adminViewAs = ${JSON.stringify(o.viewAs || '')};
  portalData = { name: 'テスト花子', seats: [], reservations: [], vacancy: null, kuroOnly: ${o.kuro ? 'true' : 'false'} }; staffName = 'テスト花子'; window.__calls = []; window.__saves = []; switchTab('home'); return 1; })()`;
const ST = `(function(){ var c = document.getElementById('home-nen'); var sh = document.getElementById('nen-sheet');
  return { slot: !!c, text: c ? c.innerText.trim() : null, sheet: sh ? sh.innerText : null, calls: window.__calls.slice(), saves: window.__saves.slice() }; })()`;
const btn = (label) => `(function(){ var root = document.getElementById('nen-sheet') || document.getElementById('home-nen'); if (!root) return 'noroot';
  var b = Array.prototype.filter.call(root.querySelectorAll('button'), function(b){ return b.innerText.trim().indexOf(${JSON.stringify(label)}) >= 0; })[0]; if (!b) return 'nobtn'; b.click(); return 'ok'; })()`;
const MINE = { [DAYS[0]]: { a: 'ok', note: '' }, [DAYS[1]]: { a: 'maybe', note: '21時から' }, [DAYS[2]]: { a: 'no', note: '' } };

try {
  console.log('\n■ 画面の通し試験（' + SIDE + '・' + path.basename(HTML) + '）');
  const P = await openPage('phone');
  if (SIDE === 'before') {
    for (const [role, o, nm] of [['キャスト', {}, 'cast'], ['黒服バイト', { kuro: true }, 'kuro'], ['管理者', { admin: true }, 'admin']]) {
      await P.ev(home(role, PAGE(), o)); await sleep(500);
      const st = await P.ev(ST);
      ok(st && !st.slot && st.calls.indexOf('/portal/nenmatsu') < 0, '前の版（' + nm + '）：カードの場所は無く取りに行かない（比べの前提）', JSON.stringify(st));
      if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(home(role, PAGE(), o)); await sleep(600); await P.shot('before_home_' + nm + '_' + sz); }
      await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
    }
  } else {
    for (const [role, o, nm, nen] of [['キャスト', {}, 'cast', PAGE()], ['黒服バイト', { kuro: true }, 'kuro', PAGE({ canList: true, mine: MINE })], ['管理者', { admin: true }, 'admin', PAGE({ canAnswer: false, canList: true })]]) {
      await P.ev(home(role, nen, o)); await sleep(500);
      const st = await P.ev(ST);
      ok(st.slot && /🎍 年末年始 もしもの出勤/.test(st.text) && st.calls.filter((c) => c === '/portal/nenmatsu').length === 1, nm + '：カードが出る（Worker を1回だけ読む・GAS の呼び出しはほかのカードの分）', JSON.stringify(st));
      if (nm === 'kuro') ok(/答えた日 3\/11/.test(st.text) && /みんなの答えを見る/.test(st.text), '黒服：答えた数・［答えを直す］・［みんなの答えを見る］', st.text);
      if (nm === 'admin') ok(!/答える/.test(st.text.replace('みんなの答えを見る', '')) && /みんなの答えを見る/.test(st.text), '管理者：一覧のボタンだけ', st.text);
      ok(!/ボス/.test(st.text), nm + '：「ボス」と書かない');
      if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await P.ev(home(role, nen, o)); await sleep(700); await P.shot('after_home_' + nm + '_' + sz); }
      await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
    }
    // 出さない形
    for (const [label, nen, o] of [['休みが終わった（open:false）', PAGE({ open: false }), {}], ['答えない・見ない人', PAGE({ canAnswer: false, canList: false }), {}], ['断られた（403）', null, {}], ['代理閲覧', PAGE(), { admin: true, viewAs: '架空みれい' }]]) {
      await P.ev(home('キャスト', nen, o)); await sleep(400); const st = await P.ev(ST);
      ok(!st.text, label + '＝何も出さない', JSON.stringify(st));
    }
    // 答える
    await P.ev(home('キャスト', PAGE({ mine: MINE }))); await sleep(500); await P.ev(btn('答えを直す')); await sleep(100);
    let st = await P.ev(ST);
    ok(st.sheet && /12\/27（日）/.test(st.sheet) && /1\/6（水）/.test(st.sheet) && /決まった出勤ではありません/.test(st.sheet), '［答えを直す］＝11日の画面', st.sheet && st.sheet.slice(0, 200));
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await sleep(300); await P.shot('after_sheet_' + sz); }
    // qa 12/21：［保存する］は下に固定（スクロールしなくても見える）・選んだチップで幅が揺れない
    const GEO = `(function(){ var b = document.getElementById('nen-save').getBoundingClientRect(); var H = window.innerHeight;
      var rows = Array.prototype.map.call(document.querySelectorAll('#nen-sheet button[onclick^="nenPick_"]'), function(x){ return Math.round(x.getBoundingClientRect().width * 10) / 10; });
      var w = []; for (var i = 0; i + 2 < rows.length; i += 3) w.push(rows.slice(i, i + 3));
      return { top: b.top, bottom: b.bottom, H: H, w: w }; })()`;
    for (const sz of Object.keys(SIZES)) {
      await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await sleep(250);
      await P.ev("(function(){ var c = document.querySelector('#nen-sheet > div'); c.scrollTop = 0; return 1; })()"); await sleep(100);
      const g0 = await P.ev(GEO);
      await P.ev("(function(){ var c = document.querySelector('#nen-sheet > div'); c.scrollTop = c.scrollHeight; return 1; })()"); await sleep(100);
      const g1 = await P.ev(GEO);
      ok(g0.top >= 0 && g0.bottom <= g0.H + 0.5 && g1.top >= 0 && g1.bottom <= g1.H + 0.5, sz + '：［保存する］は上でも下でも画面の中（固定）', JSON.stringify([g0.top, g0.bottom, g1.top, g1.bottom, g0.H]));
      const flat = g0.w.every((r) => Math.max(...r) - Math.min(...r) < 0.6);
      const same = g0.w.every((r) => Math.abs(r[0] - g0.w[0][0]) < 0.6);
      ok(flat && same, sz + '：チップは選んだ日も選んでいない日も同じ幅', JSON.stringify(g0.w.slice(0, 4)));
      await P.ev("(function(){ var c = document.querySelector('#nen-sheet > div'); c.scrollTop = 0; return 1; })()");
    }
    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);

    await P.s('Emulation.setDeviceMetricsOverride', SIZES.phone);
    await P.ev("nenPick_('2026-12-30','ok'); nenPick_('2026-12-31','maybe'); 1"); await sleep(50);
    await P.ev("(function(){ var l = document.querySelectorAll('#nen-sheet input'); var i = l[l.length - 1]; i.value = '22時から'; i.dispatchEvent(new Event('input')); return 1; })()");
    await P.ev(btn('保存する')); await sleep(300); st = await P.ev(ST);
    ok(st.saves.length === 1 && JSON.stringify(Object.keys(st.saves[0].days)) === JSON.stringify(['2026-12-30', '2026-12-31']) && st.saves[0].days['2026-12-31'].note === '22時から', '保存＝変えた日だけ・一言つき', JSON.stringify(st.saves));
    ok(/保存しました/.test(st.sheet) && /答えた日 5\/11/.test(st.text), '保存しました・ホームのカードも 5/11', st.text);
    await P.ev(btn('閉じる')); await sleep(60); st = await P.ev(ST);
    ok(st.sheet === null, '閉じる');
    // 一覧
    await P.ev(home('黒服バイト', PAGE({ canList: true, mine: MINE }), { kuro: true })); await sleep(500); await P.ev(btn('みんなの答えを見る')); await sleep(300); st = await P.ev(ST);
    ok(st.sheet && /答えた人 6\/17人/.test(st.sheet) && /○ 出られる 3人/.test(st.sheet) && /「21時から・終電まで」/.test(st.sheet) && /未回答 5人/.test(st.sheet), '一覧：日ごとに人数と名前・一言', st.sheet && st.sheet.slice(0, 300));
    if (SHOTS) for (const sz of Object.keys(SIZES)) { await P.s('Emulation.setDeviceMetricsOverride', SIZES[sz]); await sleep(300); await P.shot('after_list_' + sz); }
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
