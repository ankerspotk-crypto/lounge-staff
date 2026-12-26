#!/usr/bin/env node
'use strict';
/* ============================================================================
   ⚡PORTALW1221 ポータルの予約の追加・変更・取り消しを Worker（軍師の D1）へ先に積む（2026-12-21 R1）の画面側の試験
   ----------------------------------------------------------------------------
   node tests/portalw/run.js [portal.html]
   ・portal.html から関数を切り出して vm で実物のまま走らせる。偽物は gasFetch（Worker/GAS の答え）・描画・DOM だけ。
   ⚠️本物の Worker・GAS・LINE には一切つながない。Worker 側の試験は edge repo の tests/unit/portal-writes-1221.test.mjs
============================================================================ */
const fs = require('fs'), path = require('path'), vm = require('vm');
const t = require('../pos/lib/tiny');
const FILE = process.argv[2] || path.resolve(__dirname, '..', '..', 'portal.html');
const SRC = fs.readFileSync(FILE, 'utf8');

function fn(name) {
  const i = SRC.indexOf('\nfunction ' + name + '(');
  if (i < 0) throw new Error('関数が無い: ' + name);
  const j = SRC.indexOf('\n}\n', i);
  return SRC.slice(i + 1, j + 3);
}
function line(re) { const m = SRC.match(re); if (!m) throw new Error('行が無い: ' + re); return m[0]; }
const CODE = [
  line(/var yoyakuSendCid = \{\};[^\n]*/), fn('yoyakuCidSlot_'), fn('yoyakuCidDone_'), line(/var YOYAKU_ORIG_KEYS = [^\n]*/), line(/var YOYAKU_PENDING_BADGE = [^\n]*/), line(/var YOYAKU_FAILED_BADGE = [^\n]*/), line(/var YOYAKU_FAILED_TEXT = [^\n]*/), fn('yoyakuFailedNote_'),
  fn('yoyakuNewCid_'), fn('yoyakuCidFor_'), fn('yoyakuOrigOf_'), fn('yoyakuEdgeLocal_'), fn('loadYoyaku'),
  fn('renderYoyakuList'), fn('yoyakuOpenEdit'), fn('yoyakuCancelReservation'), fn('yoyakuSubmitRsv'), fn('yoyakuDateStr'),
].join('\n');
const tick = () => new Promise((r) => setImmediate(r));
async function settle() { for (let i = 0; i < 20; i++) await tick(); }
const TODAY = new Date(2026, 11, 21);
const D = '2026-12-21';

function rig(over) {
  over = over || {};
  const log = { fetch: [], content: [], render: 0, alerts: [], stat: '' };
  const answers = (over.answers || []).slice();
  const ctx = {
    console, JSON, Date, Math, Object, Array, String, Number, Uint8Array, Promise, setTimeout,
    window: { crypto: over.noCrypto ? undefined : require('crypto').webcrypto }, crypto: require('crypto').webcrypto,
    GAS_URL: 'https://gas.example/exec', userId: 'Uaaaa', staffName: '架空キャスト', currentTab: 'yoyaku',
    yoyakuDate: TODAY, yoyakuRsvs: [], yoyakuSubTab: 'list', yoyakuEditRsv: null, yoyakuBookedCache: {}, yoyakuBookedState: {}, yoyakuBookedAck: {},
    yoyakuSelectedCust: null, yoyakuMemberFeeMap: {}, yoyakuMyWants: [], yoyakuCastList: [], yoyakuSubmitBusy: false,
    yoyakuRsvSubs: [], yoyakuRsvMode: '本予約', yoyakuRsvAggMode: 'merge', yoyakuRsvDate: '', yoyakuRsvTime: '', yoyakuCheckTime: '',
    yoyakuRsvTantou: '', yoyakuRsvDohan: '', yoyakuRsvKara: null, yoyakuRsvTable: '未定', yoyakuRsvYoyakuCast: '', yoyakuRsvCustManual: '', yoyakuRsvYoubou: '', yoyakuRsvPax: 0, yoyakuRsvCalMonth: '', yoyakuCustMode: '', yoyakuSubSearchOpen: false, yoyakuSelfSeeded: false,
    setContent: (h) => log.content.push(h), renderYoyaku: () => { log.render++; },
    gasFetch: (u, o) => { log.fetch.push({ u, o, body: o && o.body ? JSON.parse(o.body) : null }); const a = answers.length ? answers.shift() : { ok: true }; return a instanceof Error ? Promise.reject(a) : Promise.resolve({ json: async () => a }); },
    alert: (m) => log.alerts.push(m), confirm: () => true, retryBtn_: () => '', esc: (s) => String(s == null ? '' : s),
    canEditYoyaku: () => true, edgeNoRsvStatus_: () => false, rsvPaxLabel_: (r) => r.pax + '名', karaBadge_: () => '', yoyakuWantBtn_: () => '<WANT>', yoyakuIsToday_: () => true,
    yoyakuCancelEdit: () => { ctx.yoyakuEditRsv = null; },
    yoyakuPaxErr_: () => '', rsvSubsPax_: () => 0, yoyakuBookedWarnMsg_: () => '', yoyakuCapWarnMsg_: () => '', yoyakuMemoSend_: () => (over.memo || { memo: '' }),
    yoyakuKaraSend_: () => undefined, karaSaveWarn_: () => '', yoyakuMemoClash_: () => false,
    document: { getElementById: (id) => (id === 'yrsv-status' ? { set textContent(v) { log.stat = v; }, get textContent() { return log.stat; } } : null) },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  return { ctx, log };
}
const ROW2 = { rowIdx: 2, date: D, time: '21:00', customer: '架空一', memberId: '0101', pax: 2, table: '2F カウンター1', tantouCast: '架空キャスト', yoyakuCast: '', dohanCast: '', youbou: '窓側', status: '確定', checkTime: '', subCustomers: [], aggMode: 'merge', karaoke: '', regBy: '架空黒服' };
const CID_RE = /^[A-Za-z0-9_-]{8,64}$/;

(async () => {
  t.section('cid と orig');
  {
    const { ctx } = rig();
    const a = ctx.yoyakuCidFor_({ action: 'addReservation', userId: 'U1', time: '21:00' });
    t.ok(CID_RE.test(a), '軍師の CID_RE に合う', a);
    t.eq(ctx.yoyakuCidFor_({ action: 'addReservation', userId: 'U2', time: '21:00' }), a, '同じ中身の送り直し＝同じ cid（userId は数えない）');
    t.eq(ctx.yoyakuCidFor_({ action: 'addReservation', userId: 'U1', time: '21:00', cid: 'zzzzzzzz' }), a, '前の cid が載っていても同じ');
    const b = ctx.yoyakuCidFor_({ action: 'addReservation', userId: 'U1', time: '21:30' });
    t.ok(b !== a && CID_RE.test(b), '中身を変えたら作り直す');
    const { ctx: c2 } = rig({ noCrypto: true });
    t.ok(CID_RE.test(c2.yoyakuCidFor_({ x: 1 })), '乱数の口が無い端末でも作れる');
    const o = ctx.yoyakuOrigOf_(Object.assign({ pending: 'edit', extra: 1 }, ROW2));
    t.eq(Object.keys(o).sort().join(','), ['rowIdx', 'date', 'time', 'checkTime', 'customer', 'memberId', 'pax', 'table', 'tantouCast', 'yoyakuCast', 'dohanCast', 'youbou', 'status', 'subCustomers', 'aggMode', 'karaoke'].sort().join(','), 'orig は予約の欄だけ（印や登録者は送らない）');
  }

  t.section('追加：d.edge＝GAS を待たずに一覧へ「送信中」・裏で静かに読み直す');
  {
    const list = { ok: true, name: '架空キャスト', reservations: [ROW2], casts: [], memberFeeMap: {}, myWants: [] };
    const { ctx, log } = rig({ answers: [{ ok: true, edge: true, pending: true, dup: false, cid: 'X' }, list] });
    ctx.yoyakuRsvs = [ROW2];
    ctx.yoyakuSelectedCust = { name: '架空三', no: '' };
    ctx.yoyakuRsvDate = D; ctx.yoyakuRsvTime = '22:30'; ctx.yoyakuSubTab = 'add';
    ctx.yoyakuSubmitRsv();
    await settle();
    const sent = log.fetch[0].body;
    t.ok(CID_RE.test(sent.cid) && sent.orig === undefined, '追加は cid を付ける（orig は付けない）');
    t.eq([sent.action, sent.date, sent.time, sent.customer], ['addReservation', D, '22:30', '架空三'], '今までの中身はそのまま');
    t.eq(log.content.length, 0, '読み込み中を出さない（一覧を消さない）');
    t.eq(log.fetch.length, 2, '続けて一覧を1回だけ読み直す');
    t.ok(/tab=yoyaku/.test(log.fetch[1].u) && log.fetch[1].u.indexOf('date=' + D) > 0, '読み直しは同じ日の一覧');
    t.eq(ctx.yoyakuSubTab, 'list', '枠を閉じて一覧へ');
    t.ok(log.render >= 2, '答えの前に一度描く・届いたらもう一度描く');
    t.eq(ctx.yoyakuSendCid.rsv, undefined, '送れたら cid を捨てる（次の予約は別の cid）');
  }
  {
    const { ctx, log } = rig({ answers: [new Error('net')] });
    ctx.yoyakuRsvs = [ROW2];
    ctx.yoyakuEdgeLocal_({ action: 'addReservation', date: D, time: '22:30', customer: '架空三', pax: 2, table: '未定', youbou: '誕生日' }, { cid: 'CID1' });
    await settle();
    const p = ctx.yoyakuRsvs[1];
    t.eq([p.rowIdx, p.pending, p.pendingCid, p.customer, p.regBy, p.youbou], [0, 'add', 'CID1', '架空三', '架空キャスト', '誕生日'], '手元の一覧に送信中の行（行番号 0）');
    t.eq(ctx.yoyakuRsvs.length, 2, '読み直しが失敗しても今の一覧のまま');
    t.eq(log.content.length, 0, '失敗しても「通信エラー」の画面にしない');
    ctx.yoyakuEdgeLocal_({ action: 'addReservation', date: D, time: '22:30', customer: '架空三' }, { cid: 'CID1' });
    t.eq(ctx.yoyakuRsvs.length, 2, '同じ cid は二度足さない');
    ctx.yoyakuEdgeLocal_({ action: 'addReservation', date: '2026-12-24', customer: '架空別日' }, { cid: 'CID2' });
    t.eq(ctx.yoyakuRsvs.length, 2, '見ている日と違う日の予約は足さない');
    const html = ctx.renderYoyakuList();
    const cards = html.split('<div class="yoyaku-card"').slice(1);
    t.ok(cards[0].indexOf('yoyakuOpenEdit(2)') > 0 && cards[0].indexOf('<WANT>') > 0, '書けている行は今までどおり開ける');
    t.ok(cards[1].indexOf('yoyakuOpenEdit') < 0 && cards[1].indexOf('送信中') > 0 && cards[1].indexOf('<WANT>') < 0 && cards[1].indexOf('yoyakuSetStatus') < 0, '送信中の行は開かない・来店のボタンも「あいさつ」も出さない');
    ctx.yoyakuOpenEdit(0);
    t.eq(ctx.yoyakuEditRsv, null, '送信中の行（行番号 0）は呼ばれても開かない');
  }

  t.section('変更・取り消し：orig を付ける・d.edge なら手元で直して静かに読み直す');
  {
    const { ctx, log } = rig({ answers: [{ ok: true, edge: true, cid: 'E1' }, { ok: false, error: 'x' }] });
    ctx.yoyakuRsvs = [ROW2];
    ctx.yoyakuEditRsv = ROW2; ctx.yoyakuSelectedCust = null; ctx.yoyakuRsvDate = D; ctx.yoyakuRsvTime = '21:30';
    ctx.document.getElementById = (id) => (id === 'yrsv-cust-manual' ? { value: '架空一' } : null);
    ctx.yoyakuSubmitRsv();
    await settle();
    const sent = log.fetch[0].body;
    t.eq([sent.action, sent.rowIdx, sent.time, sent.orig && sent.orig.rowIdx, sent.orig && sent.orig.time, sent.orig && sent.orig.customer], ['updateReservation', 2, '21:30', 2, '21:00', '架空一'], '変更は開いた時の予約（orig）を付ける');
    t.eq([ctx.yoyakuRsvs[0].time, ctx.yoyakuRsvs[0].pending], ['21:30', 'edit'], '手元の行を直して送信中に');
    t.eq(ctx.yoyakuRsvs[0].regBy, '架空黒服', '直していない欄はそのまま');
  }
  {
    const { ctx, log } = rig({ answers: [{ ok: false, error: 'edge_unknown', message: '入ったか分かりません。もう一度押してください' }, { ok: true, edge: true, dup: true, cid: 'C' }, new Error('net')] });
    ctx.yoyakuRsvs = [ROW2, Object.assign({}, ROW2, { rowIdx: 3, customer: '架空二' })];
    ctx.yoyakuCancelReservation(2);
    await settle();
    const b1 = log.fetch[0].body;
    t.eq([b1.action, b1.rowIdx, b1.orig.customer, CID_RE.test(b1.cid)], ['cancelReservation', 2, '架空一', true], '取り消しも cid と orig');
    t.eq(log.alerts[0], '入ったか分かりません。もう一度押してください', '分からない時は Worker の文をそのまま');
    t.eq(ctx.yoyakuRsvs.length, 2, '分からない時は一覧を変えない');
    ctx.yoyakuCancelReservation(2);
    await settle();
    t.eq(log.fetch[1].body.cid, b1.cid, '押し直しは同じ cid（二重に取り消さない）');
    t.eq(ctx.yoyakuRsvs.map((r) => r.rowIdx).join(','), '3', 'd.edge＝手元の一覧から外す');
    t.eq(log.fetch.length, 3, '静かに読み直す');
  }
  {
    const { ctx, log } = rig({ answers: [{ ok: true }, { ok: true, reservations: [] }] });
    ctx.yoyakuRsvs = [ROW2];
    ctx.yoyakuCancelReservation(2);
    await settle();
    t.eq(log.content.length, 1, 'GAS の答え（d.edge なし）は今までどおり「読み込み中」から読み直す');
    t.eq(ctx.yoyakuSendCid.rsv, undefined, 'GAS の道でも送れたら cid を捨てる');
  }

  t.section('静かな読み直し：入力中・別の日・別のタブなら描かない');
  for (const [label, mut] of [['入力中（枠が開いている）', (c) => { c.yoyakuEditRsv = ROW2; }], ['別の日へ移った', (c) => { c.yoyakuDate = new Date(2026, 11, 22); }], ['別のタブへ移った', (c) => { c.currentTab = 'home'; }], ['追加の枠', (c) => { c.yoyakuSubTab = 'add'; }]]) {
    const { ctx, log } = rig({ answers: [{ ok: true, reservations: [Object.assign({}, ROW2, { customer: '新' })] }] });
    ctx.yoyakuRsvs = [ROW2];
    ctx.loadYoyaku(true);
    mut(ctx);
    await settle();
    t.eq(log.render, 0, label + '＝描かない');
    t.eq(log.content.length, 0, label + '＝読み込み中も出さない');
  }
  {
    const { ctx, log } = rig({ answers: [{ ok: true, reservations: [Object.assign({}, ROW2, { customer: '新' })] }] });
    ctx.yoyakuRsvDate = '2026-12-30'; ctx.yoyakuRsvTime = '20:00';
    ctx.loadYoyaku(true);
    await settle();
    t.eq([log.render, ctx.yoyakuRsvs[0].customer, ctx.yoyakuRsvDate], [1, '新', '2026-12-30'], '一覧を見ている時だけ描き直す・入力の途中の値は消さない');
  }

  t.section('12/21 qa①：書き戻しが失敗した予約（Worker の wbFailed）は消さずに赤い印で残す');
  {
    const { ctx } = rig();
    const R3 = Object.assign({}, ROW2, { rowIdx: 3, time: '22:00', customer: '架空二', pax: 1 });
    const R4 = Object.assign({}, ROW2, { rowIdx: 4, time: '22:30', customer: '架空四', pax: 3 });
    ctx.yoyakuRsvs = [Object.assign({}, ROW2, { wbFailed: 'edit' }), Object.assign({}, R3, { wbFailed: 'cancel' }), R4,
      Object.assign({}, ROW2, { rowIdx: 0, time: '23:00', customer: '架空落', pax: 4, pending: 'failed', wbFailed: 'add', pendingCid: 'F1' })];
    const html = ctx.renderYoyakuList();
    const cards = html.split('<div class="yoyaku-card"').slice(1);
    t.ok(/>3<\/div><div class="lbl">本日の予約/.test(html) && />6<\/div><div class="lbl">予約人数/.test(html), '入らなかった追加は予約の数と人数に数えない（3件・6名）');
    t.ok(cards[3].indexOf('お店に届きませんでした') > 0 && cards[3].indexOf('送信中') < 0 && cards[3].indexOf('yoyakuOpenEdit') < 0 && cards[3].indexOf('<WANT>') < 0 && cards[3].indexOf('yoyakuSetStatus') < 0, '入らなかった追加＝赤い印・開かない・ボタンなし');
    t.ok(cards[3].indexOf('この予約はお店の予約表に入りませんでした') > 0, '入らなかった追加の一言');
    t.ok(cards[0].indexOf('yoyakuOpenEdit(2)') > 0 && cards[0].indexOf('さっきの変更はお店の予約表に入りませんでした') > 0 && cards[0].indexOf('yoyakuSetStatus') > 0, '変更の失敗＝今の行のまま開ける・一言を出す');
    t.ok(cards[1].indexOf('yoyakuOpenEdit(3)') > 0 && cards[1].indexOf('さっきの取り消しはお店の予約表に入りませんでした') > 0, '取り消しの失敗＝行は残る・一言');
    t.ok(cards[2].indexOf('入りませんでした') < 0 && cards[2].indexOf('お店に届きませんでした') < 0, '失敗の無い行には何も出さない');
    t.ok(html.indexOf('ボス') < 0, '画面の文に「ボス」と書かない');
  }

  t.section('静的');
  t.ok(/var PORTAL_BUILD = '2026-12-(2[2-9]|3[01])/.test(SRC), 'PORTAL_BUILD を上げた');
  t.eq((SRC.match(/PORTALW1221/g) || []).length, 9, '当て所は9か所（p9＝失敗の印）');

  process.exit(t.summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
