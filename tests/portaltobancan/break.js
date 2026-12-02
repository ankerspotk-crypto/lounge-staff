#!/usr/bin/env node
'use strict';
/* 🕘 ポータルの✓の壊し試験：portal.html を1か所ずつ壊して run.js が赤になるか。node tests/portaltobancan/break.js */
const { spawnSync } = require('child_process');
const path = require('path');
const RUN = path.join(__dirname, 'run.js');
const M = [
  // 12/3 qa C の後：shiftCan[k] は触った日にしか無い＝「触っていない日にも送る」壊しは shiftCanTouched を外しても同じ答え（等価）なので外した。触っていない日は①（前の版と1バイト同じ）が縛る
  ['欠勤にも can を付ける', "    if (shiftCanTouched[k] && shiftSelections[k] !== '欠勤' && shiftCan[k]) {", "    if (shiftCanTouched[k] && shiftCan[k]) {"],
  ['クリアしても✓が残る', "    delete shiftCan[key]; delete shiftCanTouched[key]; // 🕘 クリアした日は✓も送らない", ""],
  ['外したことを送らない', "var v = shiftCan[key] || {}; v[x[0]] = cb.checked;", "var v = shiftCan[key] || {}; if (cb.checked) v[x[0]] = true;"],
  ['開き直すと✓が消える', "    cb.type = 'checkbox'; cb.checked = !!c[x[0]];", "    cb.type = 'checkbox'; cb.checked = false;"],
  ['黒服にも出す', "  if (staffRole === 'キャスト') {\n    tobanCanRow_(g, pickerKey);", "  tobanCanRow_(g, pickerKey);\n  if (staffRole === 'キャスト') {"],
  ['qa C：触っていない方も送る', "if (Object.prototype.hasOwnProperty.call(shiftCan[k], x)) cn[x] = !!shiftCan[k][x];", "cn[x] = !!shiftCan[k][x];"],
  ['qa C：サーバの答えを✓の初めの値にしない', "var c = { open: Object.prototype.hasOwnProperty.call(mine, 'open') ? !!mine.open : srv.open, close: Object.prototype.hasOwnProperty.call(mine, 'close') ? !!mine.close : srv.close };", "var c = { open: !!mine.open, close: !!mine.close };"],
  ['qa C：ほかの人の答えを使う', "  var a = (_tbc && _tbc.key === homeCacheCtx_().key && _tbc.a) ? _tbc.a : {};", "  var a = (_tbc && _tbc.a) ? _tbc.a : {};"],
  ['qa C：キャストでなくても取りに行く', "  if (staffRole !== 'キャスト') return;   // ✓はキャストだけ（サーバも役割を見る）", ""],
  ['qa C：取りに行っている間も重ねる', "  if (_tbcReq && _tbcReq.key === key && now - _tbcReq.at >= 0 && now - _tbcReq.at < TBC_REQ_MS) return;", ""],
  ['PM 決定：メーターの母数から黒服の分を除かない', " - num(row['黒服時間報酬']); if (!(jikanR_s > 0))", "; if (!(jikanR_s > 0))"],
];
const r0 = spawnSync(process.execPath, [RUN], { encoding: 'utf8' });
if (r0.status !== 0) { console.log('⛔壊す前が赤い'); process.exit(1); }
const n0 = (/合計: (\d+) 合格/.exec(r0.stdout) || [])[1];
let bad = 0;
M.forEach(([name, a, b]) => {
  const r = spawnSync(process.execPath, [RUN], { encoding: 'utf8', env: Object.assign({}, process.env, { PTC_MUT: JSON.stringify([a, b]) }) });
  const m = /合計: (\d+) 合格 \/ (\d+) 失敗/.exec(r.stdout || '');
  const n = m ? Number(m[1]) + Number(m[2]) : -1;
  const ok = r.status === 1 && n >= Number(n0);
  if (!ok) bad++;
  console.log((ok ? '✔ 赤' : '✘ ') + '  ' + name + '（終了 ' + r.status + '・件数 ' + n + '）');
});
console.log(bad ? '✘ ' + bad + ' 本' : '✔ 全 ' + M.length + ' 本が赤');
process.exit(bad ? 1 : 0);
