#!/usr/bin/env node
'use strict';
/* 🕘 ポータルの✓の壊し試験：portal.html を1か所ずつ壊して run.js が赤になるか。node tests/portaltobancan/break.js */
const { spawnSync } = require('child_process');
const path = require('path');
const RUN = path.join(__dirname, 'run.js');
const M = [
  ['触っていない日にも can を送る', "    if (shiftCanTouched[k] && shiftSelections[k] !== '欠勤') one.can =", "    if (shiftSelections[k] !== '欠勤') one.can ="],
  ['欠勤にも can を付ける', "    if (shiftCanTouched[k] && shiftSelections[k] !== '欠勤') one.can =", "    if (shiftCanTouched[k]) one.can ="],
  ['クリアしても✓が残る', "    delete shiftCan[key]; delete shiftCanTouched[key]; // 🕘 クリアした日は✓も送らない", ""],
  ['外したことを送らない', "    cb.onchange = function () { var v = shiftCan[key] || { open: false, close: false }; v[x[0]] = cb.checked; shiftCan[key] = v; shiftCanTouched[key] = true; };", "    cb.onchange = function () { var v = shiftCan[key] || { open: false, close: false }; v[x[0]] = cb.checked; shiftCan[key] = v; shiftCanTouched[key] = cb.checked; };"],
  ['開き直すと✓が消える', "    cb.type = 'checkbox'; cb.checked = !!c[x[0]];", "    cb.type = 'checkbox'; cb.checked = false;"],
  ['黒服にも出す', "  if (staffRole === 'キャスト') {\n    tobanCanRow_(g, pickerKey);", "  tobanCanRow_(g, pickerKey);\n  if (staffRole === 'キャスト') {"],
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
