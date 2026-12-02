#!/usr/bin/env node
'use strict';
/* ============================================================================
   🕘 ポータルのシフト申請の「開店準備（19時〜）できる」「閉店作業（〜1:00）できる」✓（段3・2026-12-03 ボス決定）の試験
     node tests/portaltobancan/run.js        壊し：PTC_MUT='[前,後]' node tests/portaltobancan/run.js
   ・portal.html の本物の関数（doSubmit・pickTime・tobanCanRow_）を切り出して vm で走らせる（偽物は画面の部品と通信だけ）
   ⭐✓に触らない申請は、前の版（origin/main e8c8f26）の doSubmit と送る中身が1バイトも同じ
============================================================================ */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { execFileSync } = require('child_process');
const t = require('../pos/lib/tiny');
const { mainScript, grabFn } = require('../portalstatsfresh/lib');
const REPO = path.resolve(__dirname, '..', '..');
let NOW = fs.readFileSync(path.join(REPO, 'portal.html'), 'utf8');
if (process.env.PTC_MUT) { const [a, b] = JSON.parse(process.env.PTC_MUT); if (NOW.split(a).length !== 2) { console.error('壊す場所が1か所でない'); process.exit(3); } NOW = NOW.replace(a, () => b); }
const BASE = execFileSync('git', ['show', 'e8c8f26:portal.html'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
function el() { const o = { style: {}, children: [], className: '', textContent: '', innerHTML: '', disabled: false, checked: false, appendChild(c) { this.children.push(c); return c; }, classList: { add() {}, remove() {} } }; return o; }
function world(html) {
  const js = mainScript(html);
  const fns = ['doSubmit', 'pickTime'].concat(html.indexOf('function tobanCanRow_(') >= 0 ? ['tobanCanRow_'] : []).concat(html.indexOf('function tobanCanSrv_(') >= 0 ? ['tobanCanSrv_', 'tobanCanLoad_'] : []).map((n) => grabFn(js, n));
  const els = {};
  const sent = [];
  const sb = {
    document: { getElementById: (id) => els[id] || (els[id] = el()), createElement: () => el() },
    gasFetch: (u, o) => { sent.push(JSON.parse(o.body)); return new Promise(() => {}); },
    GAS_URL: 'x', userId: 'U1', portalData: { name: 'テスト花子' }, shiftSelections: {}, shiftRoles: {}, pendingShifts: {},
    closePicker() {}, renderShiftCal() {}, alert() {}, setTimeout() {}, console,
    homeCacheCtx_: () => ({ key: 'K' }), tokuIso_: (md) => '2026-' + ('0' + md.split('/')[0]).slice(-2) + '-' + ('0' + md.split('/')[1]).slice(-2), staffRole: 'キャスト', adminViewAs: '',
    _tbc: null, _tbcReq: null, TBC_FRESH_MS: 60000, TBC_REQ_MS: 20000, TBC_FAIL_MS: 30000,
  };
  vm.createContext(sb);
  if (html.indexOf('var shiftCan = {}, shiftCanTouched = {};') >= 0) vm.runInContext('var shiftCan = {}, shiftCanTouched = {};', sb);
  fns.forEach((f) => vm.runInContext(f, sb));
  return { sb, sent, els };
}
const SEL = { '12/5': '20:00～24:00', '12/6': '予約出勤', '12/7': '欠勤' };
function run(W, can) {
  Object.keys(SEL).forEach((k) => W.sb.pickTime(k, SEL[k], 'キャスト'));
  if (can) can(W);
  W.sb.doSubmit();
  return W.sent[0];
}
t.section('① ✓に触らない申請は前の版と1バイトも同じ');
const a = run(world(NOW)), b = run(world(BASE));
t.eq(JSON.stringify(a), JSON.stringify(b), '送る中身（submitShift）が前の版と同じ');
t.ok(a.shifts.every((s) => !('can' in s)), 'can の欄を持たない');
t.section('② 触った日だけ can を送る・欠勤には付けない・クリアした日は送らない');
const W = world(NOW);
const g = { children: [], appendChild(c) { this.children.push(c); return c; } };
W.sb.tobanCanRow_(g, '12/5');
const box = g.children[0], cbs = box.children.slice(1).map((lab) => lab.children[0]);
t.eq(cbs.length, 2, '✓は2つ（開店準備・閉店作業）');
t.ok(/開店準備（19時〜）できる/.test(box.children[1].children[1].textContent) && /閉店作業（〜1:00）できる/.test(box.children[2].children[1].textContent), '文言');
cbs[0].checked = true; cbs[0].onchange();
W.sb.tobanCanRow_(g, '12/6'); const cb6 = g.children[1].children.slice(1).map((lab) => lab.children[0]); cb6[1].checked = true; cb6[1].onchange(); cb6[1].checked = false; cb6[1].onchange();
W.sb.tobanCanRow_(g, '12/7'); const cb7 = g.children[2].children.slice(1).map((lab) => lab.children[0]); cb7[0].checked = true; cb7[0].onchange();
W.sb.tobanCanRow_(g, '12/8'); const cb8 = g.children[3].children.slice(1).map((lab) => lab.children[0]); cb8[0].checked = true; cb8[0].onchange();
W.sb.pickTime('12/8', '20:00～24:00', 'キャスト'); W.sb.pickTime('12/8', null);
W.sb.tobanCanRow_(g, '12/9'); const cb9 = g.children[4].children.slice(1).map((lab) => lab.children[0]); cb9[1].checked = true; cb9[1].onchange();
W.sb.pickTime('12/9', '20:00～24:00', 'キャスト'); W.sb.pickTime('12/9', null); W.sb.pickTime('12/9', '21:00～24:00', 'キャスト');
const p = run(W);
const of = (d) => p.shifts.find((s) => s.date === d);
t.eq(of('12/5').can, { open: true }, 'qa C：触った方だけ送る（開店だけ✓＝閉店は送らない＝サーバで変えない）');
t.eq(of('12/6').can, { close: false }, '付けて外した＝外したことを送る（サーバで消す）・触っていない開店は送らない');
t.ok(!('can' in of('12/7')), '欠勤には付けない');
t.ok(!of('12/8'), 'クリアした日は送らない');
t.ok(of('12/9') && !('can' in of('12/9')), 'クリアしてから選び直した日は、✓に触り直すまで送らない');
t.eq(JSON.stringify(Object.assign({}, of('12/5'), { can: undefined })), JSON.stringify({ date: '12/5', time: '20:00～24:00', role: 'キャスト' }), 'ほかの欄は今までと同じ');
t.section('③ もう一度開くと前に付けた✓が出る');
const g2 = { children: [], appendChild(c) { this.children.push(c); return c; } };
const W2 = world(NOW); W2.sb.tobanCanRow_(g2, '12/5'); g2.children[0].children[1].children[0].checked = true; g2.children[0].children[1].children[0].onchange();
const g3 = { children: [], appendChild(c) { this.children.push(c); return c; } }; W2.sb.tobanCanRow_(g3, '12/5');
t.eq(g3.children[0].children[1].children[0].checked, true, '開き直しても✓のまま');
t.ok(/staffRole === 'キャスト'\) \{\n    tobanCanRow_\(g, pickerKey\);/.test(NOW), 'キャストの時だけ出す（黒服・体験の枠には出さない）');
t.section('④ qa C：✓の初めの値＝前に答えた「できる」（サーバ tab=tobancan の答え）・触っていない方は送らない');
const W4 = world(NOW);
W4.sb._tbc = { key: 'K', at: Date.now(), ttl: 60000, a: { '2026-12-05': { open: true, close: true } } };
const g4 = { children: [], appendChild(c) { this.children.push(c); return c; } };
W4.sb.tobanCanRow_(g4, '12/5');
const c4 = g4.children[0].children.slice(1).map((lab) => lab.children[0]);
t.eq([c4[0].checked, c4[1].checked], [true, true], '前に答えた「できる」が✓で出る');
c4[1].checked = false; c4[1].onchange();
const p4 = run(W4);
t.eq(p4.shifts.find((x) => x.date === '12/5').can, { close: false }, '閉店だけ外した＝閉店だけ送る（開店のできるはサーバで残る）');
const W5 = world(NOW); W5.sb._tbc = { key: 'other', at: Date.now(), ttl: 60000, a: { '2026-12-05': { open: true, close: true } } };
const g5 = { children: [], appendChild(c) { this.children.push(c); return c; } }; W5.sb.tobanCanRow_(g5, '12/5');
t.eq(g5.children[0].children[1].children[0].checked, false, 'ほかの人（代理閲覧の相手が替わった）の答えは使わない');
const W6 = world(NOW); const urls = []; W6.sb.gasFetch = (u) => { urls.push(u); return new Promise(() => {}); }; W6.sb.tobanCanLoad_(); W6.sb.tobanCanLoad_();
t.ok(urls.length === 1 && /action=portal&tab=tobancan&userId=U1/.test(urls[0]), '答えを取りに行く（tab=tobancan・取りに行っている間は重ねない）', JSON.stringify(urls));
const W7 = world(NOW); W7.sb.staffRole = '黒服バイト'; const u7 = []; W7.sb.gasFetch = (u) => { u7.push(u); return new Promise(() => {}); }; W7.sb.tobanCanLoad_();
t.eq(u7.length, 0, 'キャストでない人は取りに行かない');
t.ok(/num\(row\['特別日手当'\]\) - num\(row\['黒服時間報酬'\]\)/.test(NOW), 'PM 決定：バック率メーターの母数から当番の黒服の分を除く（給与の計算と同じ）');
const ok = t.summary();
console.log('\n合計: ' + t.S.pass + ' 合格 / ' + t.S.fail + ' 失敗');
process.exit(ok ? 0 : 1);
