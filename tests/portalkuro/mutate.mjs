#!/usr/bin/env node
/* 👔 portal.html の黒服の作りの壊し試験：1か所ずつ壊した portal.html を browser.mjs（画面の通し試験）で開き、赤くなるかを見る。
     node tests/portalkuro/mutate.mjs --fixtures <GAS の答え JSON> --tmp <作業フォルダ>
   ⭐1本ずつ順に（Chrome を同時に何本も立てない）。browser.mjs は5分で止まる見張りつき。 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : ''; };
const FIX = arg('fixtures'), TMP = arg('tmp');
if (!FIX || !TMP) { console.error('使い方: --fixtures <json> --tmp <dir>'); process.exit(2); }
const HERE = path.dirname(new URL(import.meta.url).pathname);
const REPO = path.resolve(HERE, '..', '..');
const src = fs.readFileSync(path.join(REPO, 'portal.html'), 'utf8');
const M = [
  ['switchTab の関所を外す', "  if (typeof kuroAllows_ === 'function' && !kuroAllows_(tab)) { switchTabActive('home'); renderHome(); return; } // 👔 黒服＝5つ以外はホームへ（直接呼ばれても通さない）", ''],
  ['黒服のホームを使わない', "  if (typeof kuroOnlyNow_ === 'function' && kuroOnlyNow_()) { renderKuroHome_(); return; }", "  if (false) { renderKuroHome_(); return; }"],
  ['メニューを絞らない', "  if (typeof kuroOnlyNow_ === 'function' && kuroOnlyNow_()) castKeys = castKeys.filter(", "  if (false) castKeys = castKeys.filter("],
  ['メニューに予約管理を足す', "var KURO_KEYS = ['board', 'shift', 'stats', 'skill'];", "var KURO_KEYS = ['board', 'shift', 'stats', 'skill', 'yoyaku'];"],
  ['給与明細のサブタブを絞らない', "  var payOnly = onLeave || (typeof kuroOnlyNow_ === 'function' && kuroOnlyNow_());", "  var payOnly = onLeave;"],
  ['ホームの特別ボーナスのカードを出さない', "homeShiftCardHtml_() + homeDecBonusCard() + homeMenu());", "homeShiftCardHtml_() + homeMenu());"],
  ['覚えの版を上げない', "? 'v8e' : 'v8';", "? 'v7e' : 'v7';"],
  ['キャスト表示でない管理者にも効かせる', '(!isAdmin || previewMode)', '(true)'],
  ['覚えに書く前に落とさない', "  if (d && typeof stripKuroData_ === 'function') d = stripKuroData_(Object.assign({}, d));", '  if (false) d = 0;'],
  ['Worker の「今日」を黒服でも呼ぶ（edgeKick_）', "    if (!liteOk || (typeof kuroOnlyNow_ === 'function' && kuroOnlyNow_())) { restOnce_(''); return; }", "    if (!liteOk) { restOnce_(''); return; }"],
  ['黒服のホームに次の出勤を出さない', "'</div>' + homeShiftCardHtml_() + homeDecBonusCard() + homeMenu());", "'</div>' + homeDecBonusCard() + homeMenu());"],
  ['お知らせも落とす', "var KURO_STRIP_KEYS_ = ['seats', 'working', 'reservations', 'vacancy'];", "var KURO_STRIP_KEYS_ = ['seats', 'working', 'reservations', 'vacancy', 'notices'];"],
];
let bad = 0;
for (const [name, a, b] of M) {
  if (src.split(a).length !== 2) { console.log('⛔壊す場所が1か所でない：' + name); bad++; continue; }
  const p = path.join(TMP, 'mut_portal.html');
  fs.writeFileSync(p, src.replace(a, () => b));
  const r = spawnSync(process.execPath, [path.join(HERE, 'browser.mjs'), '--html', p, '--fixtures', FIX, '--side', 'after', '--out', path.join(TMP, 'shots_mut'), '--tmp', TMP], { encoding: 'utf8', timeout: 360000 });
  const m = /(\d+) 件が失敗/.exec(r.stdout || '');
  const red = r.status !== 0;
  if (!red) bad++;
  console.log((red ? '✔ 赤 ' : '✘ 緑のまま ') + name + '  ' + (m ? m[0] : '（終了 ' + r.status + '）'));
}
console.log(bad ? '✘ ' + bad + ' 本が赤くならない' : '✔ 全 ' + M.length + ' 本が赤');
process.exit(bad ? 1 : 0);
