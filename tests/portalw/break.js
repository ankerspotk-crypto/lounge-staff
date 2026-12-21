#!/usr/bin/env node
'use strict';
// ⚡PORTALW1221 壊しの試験：portal.html の写しを1か所ずつ壊して tests/portalw/run.js が赤になるか（緑のままなら試験が見ていない）
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');
const SRC = fs.readFileSync(path.resolve(__dirname, '..', '..', 'portal.html'), 'utf8');
const B = [
  ['送信中の行も開ける', 'var canEdit = canEditYoyaku() && !r.pending;', 'var canEdit = canEditYoyaku();'],
  ['cid に userId を数える', "return k === 'userId' || k === 'cid' ? undefined : v;", "return k === 'cid' ? undefined : v;"],
  ['cid を毎回作り直す', 'if (!yoyakuSendCid || yoyakuSendCid.sig !== sig) yoyakuSendCid', 'if (true) yoyakuSendCid'],
  ['静かな読み直しの失敗でエラー画面', "    .catch(function(e){ if (quiet) return; setContent(", "    .catch(function(e){ setContent("],
  ['入力中でも描き直す', "if (yoyakuSubTab === 'list' && !yoyakuEditRsv) renderYoyaku();", "renderYoyaku();"],
  ['別の日でも描き直す', "|| yoyakuDateStr(yoyakuDate) !== qDate) return;", ") return;"],
  ['静かな読み直しで読み込み中', "if (!quiet) { yoyakuSelectedCust = null; setContent(", "if (true) { yoyakuSelectedCust = null; setContent("],
  ['同じ cid を二度足す', " && !yoyakuRsvs.some(function(r) { return r.pendingCid === d.cid; })", ''],
  ['変更に orig を付けない', 'if (yoyakuEditRsv) payload.orig = yoyakuOrigOf_(yoyakuEditRsv);', ''],
  ['取り消しに orig を付けない', ", orig: yoyakuOrigOf_(rsv) }; // ⚡PORTALW1221 p5", ' }; // ⚡PORTALW1221 p5'],
  ['d.edge でも読み込み中から', "      if (d.edge) { yoyakuEdgeLocal_(payload, d); return; }", ''],
  ['送れても cid を残す', "  yoyakuSendCid = null;\n  yoyakuBookedCache = {}; yoyakuBookedState = {};\n  if (currentTab", "  yoyakuBookedCache = {}; yoyakuBookedState = {};\n  if (currentTab"],
  ['送信中の行を開く', "if (!rsv || rsv.pending || !(rowIdx >= 2)) return;", "if (!rsv) return;"],
  ['分からない時に Worker の文を出さない', "alert(d.error === 'edge_unknown' && d.message ? d.message : 'エラー: ' + (d.error || ''));", "alert('エラー: ' + (d.error || ''));"],
  ['送信中の行に来店のボタン', "var statusBtns = r.pending === 'failed' ? YOYAKU_FAILED_BADGE : r.pending ? YOYAKU_PENDING_BADGE\n      : r.status", "var statusBtns = r.status"],
  ['入らなかった追加も「送信中」と出す', "var statusBtns = r.pending === 'failed' ? YOYAKU_FAILED_BADGE : r.pending", "var statusBtns = r.pending"],
  ['失敗の一言を出さない', "      + yoyakuFailedNote_(r)\n", ''],
  ['入らなかった追加も数える', "var counted = all.filter(function(r){ return r.pending !== 'failed'; });", 'var counted = all;'],
  ['取り消しの失敗の一言を変更の文で出す', "function yoyakuFailedNote_(r) { var t = r && YOYAKU_FAILED_TEXT[r.wbFailed];", "function yoyakuFailedNote_(r) { var t = r && r.wbFailed && YOYAKU_FAILED_TEXT.edit;"],
  ['手元で変更を直さない', "o.pending = 'edit'; return o;", "return r;"],
];
let bad = 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portalw-break-'));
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
