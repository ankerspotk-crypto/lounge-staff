#!/usr/bin/env node
'use strict';
/* ============================================================================
   🎍NENMATSU1221 年末年始 もしもの出勤（ポータルの画面側）の試験
   node tests/nenmatsu/run.js [portal.html]
   ・portal.html の🎍の部分を切り出して vm で実物のまま走らせる。偽物は Worker の答え（_paRawFetch）・DOM の小さな置き換えだけ。
   ⚠️本物の Worker・GAS・LINE には一切つながない。Worker 側の試験は edge repo の tests/unit/nenmatsu-1221.test.mjs
============================================================================ */
const fs = require('fs'), path = require('path'), vm = require('vm');
const t = require('../pos/lib/tiny');
const FILE = process.argv[2] || path.resolve(__dirname, '..', '..', 'portal.html');
const SRC = fs.readFileSync(FILE, 'utf8');
const i0 = SRC.indexOf('/* 🎍NENMATSU1221'), i1 = SRC.indexOf('/* 🚃SHUDEN 2026-12-19');
if (i0 < 0 || i1 < i0) { console.error('🎍の部分が見つかりません'); process.exit(1); }
const BLOCK = SRC.slice(i0, i1);
const tick = () => new Promise((r) => setImmediate(r));
async function settle() { for (let i = 0; i < 30; i++) await tick(); }
const DAYS = ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06'];
const page = (o) => Object.assign({ period: 'nenmatsu2026', title: '年末年始 もしもの出勤', from: DAYS[0], to: DAYS[10], days: DAYS, open: true, canAnswer: true, canList: false, mine: {} }, o || {});

function rig(over) {
  over = over || {};
  const answers = (over.answers || []).slice();
  const log = { calls: [] };
  const els = {};
  const mkEl = (id) => ({ id, innerHTML: '', _style: '', setAttribute(k, v) { if (k === 'style') this._style = v; }, parentNode: { removeChild: (e) => { delete els[e.id]; } } });
  const document = {
    getElementById: (id) => els[id] || null,
    createElement: () => mkEl(''),
    body: { appendChild: (e) => { els[e.id] = e; } },
  };
  if (over.homeEl !== false) els['home-nen'] = mkEl('home-nen');
  const ctx = {
    console, JSON, Date, Math, Object, Array, String, Number, Uint8Array, Promise, setTimeout, clearTimeout, AbortController,
    window: { crypto: require('crypto').webcrypto }, crypto: require('crypto').webcrypto, document,
    EDGE_URL: 'https://edge.example', _edgeTok: 'tok', userId: 'Uaaaa', adminViewAs: over.viewAs || '', previewMode: !!over.preview,
    edgeReady_: () => Promise.resolve(over.edgeDown ? false : true), edgeClear_: () => {},
    homeCacheCtx_: () => ({ key: ctx.__key || 'me' }),
    _paRawFetch: (u, o) => {
      log.calls.push({ u, o, body: o && o.body ? JSON.parse(o.body) : null });
      const a = answers.length ? answers.shift() : { status: 200, j: { ok: true, data: page() } };
      if (a instanceof Error) return Promise.reject(a);
      return Promise.resolve({ status: a.status || 200, json: async () => a.j });
    },
  };
  vm.createContext(ctx);
  vm.runInContext(BLOCK, ctx);
  return { ctx, log, els };
}
const card = (r) => (r.els['home-nen'] || {}).innerHTML || '';
const sheet = (r) => (r.els['nen-sheet'] || {}).innerHTML || '';

(async () => {
  t.section('カード：出すかはサーバの答えだけ');
  {
    const r = rig();
    t.eq(r.ctx.nenCardHtml_(null), '', '答えが無い＝出さない');
    t.eq(r.ctx.nenCardHtml_(page({ open: false })), '', '休みが終わった（open:false）＝出さない');
    t.eq(r.ctx.nenCardHtml_(page({ canAnswer: false, canList: false })), '', '答えない・見ない人（体験・派遣・休職中）＝出さない');
    const a = r.ctx.nenCardHtml_(page());
    t.ok(a.indexOf('nenOpen_()') > 0 && a.indexOf('まだ答えていません') > 0 && a.indexOf('nenOpenList_') < 0, 'キャスト：答えるボタンだけ（一覧は出さない）');
    const b = r.ctx.nenCardHtml_(page({ mine: { [DAYS[0]]: { a: 'ok' }, [DAYS[1]]: { a: 'maybe', note: 'x' }, [DAYS[2]]: { a: 'no' } } }));
    t.ok(b.indexOf('答えた日 3/11') > 0 && b.indexOf('○1') > 0 && b.indexOf('△1') > 0 && b.indexOf('×1') > 0 && b.indexOf('答えを直す') > 0, '答えた数と［答えを直す］');
    const c = r.ctx.nenCardHtml_(page({ canAnswer: false, canList: true }));
    t.ok(c.indexOf('nenOpenList_()') > 0 && c.indexOf('nenOpen_()') < 0, '管理者：一覧だけ');
    t.ok(c.indexOf('ボス') < 0 && a.indexOf('ボス') < 0, '「ボス」と書かない');
  }
  for (const [label, o] of [['代理閲覧', { viewAs: '架空キャスト' }], ['キャスト表示', { preview: true }]]) {
    const r = rig(o);
    t.eq(r.ctx.homeNenCard_(), '', label + 'の間は枠も出さない');
    r.ctx.loadNen_(); await settle();
    t.eq(r.log.calls.length, 0, label + 'の間は取りに行かない');
  }
  {
    const r = rig({ answers: [{ status: 200, j: { ok: true, data: page() } }] });
    r.ctx.loadNen_(); await settle();
    t.ok(card(r).indexOf('答える') > 0, '読めたらカードを描く');
    t.eq(r.log.calls[0].u, 'https://edge.example/portal/nenmatsu', 'Worker の口を読む（GAS は呼ばない）');
    r.ctx.loadNen_(); await settle();
    t.eq(r.log.calls.length, 1, '10分は覚える（ホームを描き直しても取り直さない）');
    r.ctx.__key = 'other';
    t.eq(r.ctx.nenNow_(), null, '相手が替わったら前の答えは使わない');
  }
  {
    const r = rig({ answers: [{ status: 200, j: { ok: true, data: page() } }, new Error('net'), { status: 403, j: { ok: false, error: 'retired' } }] });
    r.ctx.loadNen_(); await settle();
    r.ctx._nen.at = 0; r.ctx.loadNen_(); await settle();
    t.ok(card(r).indexOf('答える') > 0, '通信の失敗＝前のカードのまま');
    r.ctx._nen.at = 0; r.ctx.loadNen_(); await settle();
    t.eq(card(r), '', '断られた（403）＝出さない');
  }
  {
    const r = rig({ edgeDown: true });
    r.ctx.loadNen_(); await settle();
    t.eq(card(r), '', 'Worker につながらない端末＝出さない（ほかは止めない）');
  }

  t.section('答える：変えた日だけ・cid・同じボタンで未回答・一言');
  {
    const saved = page({ mine: { [DAYS[0]]: { a: 'ok', note: '' }, [DAYS[1]]: { a: 'maybe', note: '21時から' } } });
    const r = rig({ answers: [{ status: 200, j: { ok: true, data: page({ mine: { [DAYS[0]]: { a: 'ok', note: '' } } }) } },
      { status: 0, j: { ok: false, error: '時間がかかりすぎました' } }, { status: 200, j: { ok: true, dup: false, data: saved } }] });
    r.ctx.loadNen_(); await settle();
    r.ctx.nenOpen_();
    t.ok(sheet(r).indexOf('12/27（日）') > 0 && sheet(r).indexOf('1/6（水）') > 0, '11日を曜日つきで出す');
    r.ctx.nenSaveGo_(); await settle();
    t.eq(r.log.calls.length, 1, '何も変えていない＝送らない');
    t.ok(sheet(r).indexOf('変わったところはありません') > 0, 'そう伝える');
    r.ctx.nenPick_(DAYS[1], 'maybe');
    t.ok(sheet(r).indexOf('placeholder="ひとこと') > 0, '時間しだい＝一言の欄');
    // qa 12/21：一言は「字」で40（絵文字の途中で切らない）・欄にも切った値を戻す
    const el = { value: '🎍'.repeat(45) };
    r.ctx.nenNote_(DAYS[1], el);
    t.eq(el.value, '🎍'.repeat(40), '一言は字で40（欄も40字に戻す）');
    t.eq(r.ctx._nenForm.v[DAYS[1]].note, '🎍'.repeat(40), '覚えるのも40字（サロゲートの片割れを残さない）');
    const el2 = { value: 'a'.repeat(39) + '😀😀' };
    r.ctx.nenNote_(DAYS[1], el2);
    t.eq(el2.value, 'a'.repeat(39) + '😀', '39字＋絵文字2つ＝40字目の絵文字まで');
    t.ok(sheet(r).indexOf('maxlength') < 0, 'maxlength（UTF-16 で数える）を使わない');
    r.ctx.nenNote_(DAYS[1], { value: '21時から' });
    r.ctx.nenPick_(DAYS[2], 'no'); r.ctx.nenPick_(DAYS[2], 'no');
    r.ctx.nenSaveGo_(); await settle();
    const b1 = r.log.calls[1].body;
    t.eq(JSON.stringify(b1.days), JSON.stringify({ [DAYS[1]]: { a: 'maybe', note: '21時から' } }), '変えた日だけ送る（2回押した日は未回答に戻って変化なし）');
    t.ok(/^[A-Za-z0-9_-]{8,64}$/.test(b1.cid), 'cid は Worker の形');
    t.ok(sheet(r).indexOf('時間がかかりすぎました') > 0, '届いたか分からない＝そのまま伝える（枠は閉じない）');
    r.ctx.nenSaveGo_(); await settle();
    t.eq(r.log.calls[2].body.cid, b1.cid, '同じ中身の押し直しは同じ cid（二重に書かない）');
    t.ok(sheet(r).indexOf('保存しました') > 0, '保存しました');
    t.ok(card(r).indexOf('答えた日 2/11') > 0, 'ホームのカードも保存の後の答えに');
    t.eq(r.ctx._nenSave, null, '保存できたら cid を捨てる');
    r.ctx.nenPick_(DAYS[3], 'ok');
    r.ctx.nenSaveGo_(); await settle();
    t.ok(r.log.calls[3].body.cid !== b1.cid, '次の保存は別の cid');
    r.ctx.nenClose_();
    t.eq(r.els['nen-sheet'], undefined, '閉じる');
  }
  {
    const r = rig({ answers: [{ status: 200, j: { ok: true, data: page({ canAnswer: false }) } }] });
    r.ctx.loadNen_(); await settle();
    r.ctx.nenOpen_();
    t.eq(r.els['nen-sheet'], undefined, '答えない人は呼ばれても開かない');
  }

  t.section('一覧（管理者と黒服）');
  {
    const list = { people: 3, answered: 2, days: DAYS.map((d, i) => ({ day: d, ok: i ? [] : [{ name: '架空<b>みれい</b>', kind: 'cast' }], maybe: i ? [] : [{ name: '架空くろ', kind: 'kuro', note: '終電<まで' }], no: [], none: [{ name: '架空さく', kind: 'cast' }] })) };
    const r = rig({ answers: [{ status: 200, j: { ok: true, data: page({ canAnswer: false, canList: true }) } }, { status: 200, j: { ok: true, data: list } }] });
    r.ctx.loadNen_(); await settle();
    r.ctx.nenOpenList_();
    t.ok(sheet(r).indexOf('読み込み中') > 0, 'まず読み込み中');
    await settle();
    const h = sheet(r);
    t.eq(r.log.calls[1].u, 'https://edge.example/portal/nenmatsu/list', '一覧の口');
    t.ok(h.indexOf('答えた人 2/3人') > 0 && h.indexOf('○ 出られる 1人') > 0 && h.indexOf('△ 時間しだい 1人') > 0 && h.indexOf('・ 未回答 1人') > 0, '日ごとに人数');
    t.ok(h.indexOf('（黒服）') > 0 && h.indexOf('「終電&lt;まで」') > 0, '黒服の印・時間しだいの一言');
    t.ok(h.indexOf('<b>みれい') < 0 && h.indexOf('&lt;b&gt;') > 0, '名前は文字として出す（HTML にしない）');
  }
  {
    const r = rig({ answers: [{ status: 200, j: { ok: true, data: page({ canAnswer: true, canList: false }) } }] });
    r.ctx.loadNen_(); await settle();
    r.ctx.nenOpenList_();
    t.eq(r.log.calls.length, 1, '一覧を見られない人は呼ばれても取りに行かない（サーバも断る）');
  }

  t.section('つなぎ（静的）');
  t.eq((SRC.match(/homeNenCard_\(\)/g) || []).length, 4, 'カードの枠は 黒服・管理者・キャストのホームの3か所（＋定義）');
  t.eq((SRC.match(/loadNen_\(\);/g) || []).length, 3, '取りに行くのも3か所');
  t.ok(/var PORTAL_BUILD = '2026-12-22r1'/.test(SRC), 'PORTAL_BUILD（R1 で年末年始の後に上げた）');
  t.ok(BLOCK.indexOf('GAS_URL') < 0 && BLOCK.indexOf('gasFetch') < 0, 'GAS は呼ばない');

  process.exit(t.summary() ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
