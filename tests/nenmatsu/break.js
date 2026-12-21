#!/usr/bin/env node
'use strict';
// 🎍NENMATSU1221 壊しの試験：portal.html の写しを1か所ずつ壊して tests/nenmatsu/run.js が赤になるか（緑のままなら試験が見ていない）
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');
const SRC = fs.readFileSync(path.resolve(__dirname, '..', '..', 'portal.html'), 'utf8');
const B = [
  ['休みが終わっても出す', "if (!d || d.open !== true || (d.canAnswer !== true && d.canList !== true)) return '';", "if (!d || (d.canAnswer !== true && d.canList !== true)) return '';"],
  ['キャストにも一覧のボタン', "if (d.canList === true) h += '<button type=\"button\" onclick=\"nenOpenList_()\"", "if (true) h += '<button type=\"button\" onclick=\"nenOpenList_()\""],
  ['代理閲覧でも出す', 'function nenSkip_() { return !!adminViewAs || ', 'function nenSkip_() { return '],
  ['キャスト表示でも出す', "!!(typeof previewMode !== 'undefined' && previewMode) || ", ''],
  ['10分覚えない', "if (!force && _nen && _nen.key === key && now - _nen.at >= 0 && now - _nen.at < (_nen.ttl || NEN_FRESH_MS)) { paintNen_(); return; }", ''],
  ['相手が替わっても前の答え', "return (_nen && _nen.key === key) ? _nen.d : null;", 'return _nen ? _nen.d : null;'],
  ['通信の失敗でカードを消す', "d: j && j.status === 403 ? null : nenNow_() };", 'd: null };'],
  ['断られてもカードを残す', "ttl: j && j.status === 403 ? NEN_FRESH_MS : NEN_FAIL_MS, d: j && j.status === 403 ? null : nenNow_() };", 'ttl: NEN_FAIL_MS, d: nenNow_() };'],
  ['全部の日を送る', "if (v.a !== (m.a || '') || (v.a === 'maybe' && note !== String(m.note || ''))) days[k]", 'days[k]'],
  ['同じボタンで未回答に戻らない', "f.v[k].a = f.v[k].a === a ? '' : a;", 'f.v[k].a = a;'],
  ['押し直しで cid を作り直す', "if (!_nenSave || _nenSave.sig !== sig) _nenSave", 'if (true) _nenSave'],
  ['保存しても cid を残す', "    _nenSave = null;\n    _nen = { key: key", "    _nen = { key: key"],
  ['保存の後にカードを直さない', "    _nen = { key: key, at: Date.now(), ttl: NEN_FRESH_MS, d: j.data };\n    paintNen_();\n    nenOpen_();", "    nenOpen_();"],
  ['失敗を伝えない', "if (!j || !j.ok || !j.data) { f.err = (j && j.error) || '保存できませんでした。もう一度押してください'; nenRender_(); return; }", "if (!j || !j.ok || !j.data) { nenRender_(); return; }"],
  ['名前を HTML のまま出す', "'<span style=\"display:inline-block;margin:2px 6px 2px 0;font-size:13px;color:#efe4cd\">' + nenE_(p.name)", "'<span style=\"display:inline-block;margin:2px 6px 2px 0;font-size:13px;color:#efe4cd\">' + p.name"],
  ['一言を出さない', "(withNote && p.note ?", '(false ?'],
  ['未回答を出さない', " + line('・', '未回答', '#9a8f78', x.none)", ''],
  ['答えない人にも開く', "var d = nenNow_(); if (!d || d.canAnswer !== true) return;\n  var v = {};", "var d = nenNow_(); if (!d) return;\n  var v = {};"],
  ['黒服のホームに出さない', 'homeDecBonusCard() + homeNenCard_() + homeMenu());', 'homeDecBonusCard() + homeMenu());'],
  ['qa：一言を UTF-16 で切る', "function nenCut_(s) { return Array.from(String(s == null ? '' : s)).slice(0, NEN_NOTE_MAX).join(''); }", "function nenCut_(s) { return String(s == null ? '' : s).slice(0, NEN_NOTE_MAX); }"],
  ['qa：欄に切った値を戻さない', "if (t !== String(el.value || '')) el.value = t; ", ''],
  ['qa：maxlength に戻す', `'<input type="text" value="' + nenE_(cur.note)`, `'<input type="text" maxlength="40" value="' + nenE_(cur.note)`],
  ['GAS を呼ぶ', "nenCall_('/portal/nenmatsu').then(function (j) {", "gasFetch(GAS_URL + '?action=portal&tab=nenmatsu').then(function (r) { return r.json(); }).then(function (j) {"],
];
let bad = 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nen-break-'));
for (const [name, a, b] of B) {
  const n = SRC.split(a).length - 1;
  if (n !== 1) { console.log('✘ 壊す場所が', n, 'か所:', name); bad++; continue; }
  const f = path.join(dir, 'portal.html');
  fs.writeFileSync(f, SRC.replace(a, b));
  const r = spawnSync(process.execPath, [path.join(__dirname, 'run.js'), f], { encoding: 'utf8' });
  if (r.status === 0) { console.log('✘ 緑のまま:', name); bad++; } else console.log('✔ 赤になった:', name);
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(bad ? '\n✘ ' + bad + ' 件の壊しを見逃した' : '\n✔ 壊し ' + B.length + ' 件すべて赤');
process.exit(bad ? 1 : 0);
