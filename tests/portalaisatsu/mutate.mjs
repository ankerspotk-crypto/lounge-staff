#!/usr/bin/env node
/* 👋 あいさつ（画面）の壊し試験：当てた portal.html を1か所ずつ壊して browser.mjs を走らせ、どれも赤＋総数が減らない（途中で止まっていない）を見る。
     node tests/portalaisatsu/mutate.mjs --html <当てた portal.html> --out <フォルダ> [--tmp <dir>] */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : d; };
const HTML = arg('html'), OUT = arg('out'), TMP = arg('tmp', '');
const B = path.join(path.dirname(fileURLToPath(import.meta.url)), 'browser.mjs');
const M = [
  ['理由が無くても送る', "  if (!p.reason) { alert('あいさつに行きたい理由を選んでください'); return; }", "  if (false) { alert('あいさつに行きたい理由を選んでください'); return; }"],
  ['開いてすぐの押しを止めない', "function aisatsuChoose_(k) {\n  if (!aisatsuArmed_()) return;", "function aisatsuChoose_(k) {"],
  ['通信エラーで送信中を外さない', "    alert(d.already ? 'このお客様へのあいさつは、もう黒服に伝えてあります' : '黒服に伝えました（行けるかどうかは当日、黒服が決めます）');\n  })\n  .catch(function(){ done(); alert('通信エラー'); });", "    alert(d.already ? 'このお客様へのあいさつは、もう黒服に伝えてあります' : '黒服に伝えました（行けるかどうかは当日、黒服が決めます）');\n  })\n  .catch(function(){ alert('通信エラー'); });"],
  ['サーバの断りで送信中を外さない', "    if (!d.ok) { done(); alert('エラー: ' + (d.error || '不明')); return; }\n    if (yoyakuMyWants.indexOf(rowIdx) < 0) yoyakuMyWants.push(rowIdx);\n    done();\n    alert(d.already", "    if (!d.ok) { alert('エラー: ' + (d.error || '不明')); return; }\n    if (yoyakuMyWants.indexOf(rowIdx) < 0) yoyakuMyWants.push(rowIdx);\n    done();\n    alert(d.already"],
  ['黒服・管理者にも出す', "  if (staffRole !== 'キャスト' && staffRole !== '体験') return false;\n  if (r.status === 'キャンセル'", "  if (r.status === 'キャンセル'"],
  ['理由のキーを送らない', "rsvDate: p.dateStr, comment: comment, aisatsu: p.reason,", "rsvDate: p.dateStr, comment: comment,"],
  ['ボタンの文字を戻す', "'👋 あいさつ 送信済み（タップで取消）' : '👋 あいさつに行きたい') // 👋AISATSU p3", "'✋ つきたい 送信済み（タップで取消）' : '✋ このお客様につきたい') // 👋AISATSU p3"],
  ['取消の確認の文を戻す', "'へのあいさつ」を取り消します。よろしいですか？')) return; // 👋AISATSU p4", "'につきたい」を取り消します。よろしいですか？')) return; // 👋AISATSU p4"],
  ['連打の止め（板を閉じる・送信中）を両方外す', "  if (yoyakuWantBusy[rowIdx]) return;\n  var r = null;\n  for (var i = 0; i < yoyakuRsvs.length; i++) if (yoyakuRsvs[i].rowIdx === rowIdx) r = yoyakuRsvs[i];\n  var ce = document.getElementById('aisatsu-comment');\n  var comment = ce ? String(ce.value || '').trim() : '';\n  aisatsuClose_();\n  if (!r) return;",
    "  var r = null;\n  for (var i = 0; i < yoyakuRsvs.length; i++) if (yoyakuRsvs[i].rowIdx === rowIdx) r = yoyakuRsvs[i];\n  var ce = document.getElementById('aisatsu-comment');\n  var comment = ce ? String(ce.value || '').trim() : '';\n  if (!r) return;"],
  ['一言の前後の空白を落とさない', "  var comment = ce ? String(ce.value || '').trim() : '';\n  aisatsuClose_();", "  var comment = ce ? String(ce.value || '') : '';\n  aisatsuClose_();"],
  ['送るボタンを最初から押せる', "class=\"ais-send\" disabled onclick", "class=\"ais-send\" onclick"],
  ['💺タブに🙋着席希望を戻す', "\"setSeatReqType(\\'NG\\')\">🚫 NG</button>'\n", "\"setSeatReqType(\\'NG\\')\">🚫 NG</button>'\n    + '<button class=\"req-filter-btn' + (seatReqType === '希望' ? ' active' : '') + '\" onclick=\"setSeatReqType(\\'希望\\')\">🙋 着席希望</button>'\n"],
  ['💺タブの既定を🙋（希望）のままにする', "var seatReqType = 'キャスト希望';", "var seatReqType = '希望';"],
  ['💺タブの既定を🚫NG にする', "var seatReqType = 'キャスト希望';", "var seatReqType = 'NG';"],
  ['💺タブのあいさつの案内を消す', "お客様へのあいさつは、予約のカードの「👋 あいさつに行きたい」から送れます。", ""],
  ['💺タブの NG・キャスト希望の送る形を変える（rsvDate を付ける）', "type: seatReqType, targets: targets, storeWide: storeWide, comment: comment })", "type: seatReqType, targets: targets, storeWide: storeWide, comment: comment, rsvDate: yoyakuDateStr(yoyakuDate) })"]
];
const tot = (s) => { const m = /TOTAL=(\d+) FAIL=(\d+)/.exec(s); return m ? { total: +m[1], fail: +m[2] } : null; };
const runOne = (mut, i) => spawnSync('node', [B, '--html', HTML, '--side', 'after', '--out', path.join(OUT, 'mut' + i)].concat(TMP ? ['--tmp', TMP] : []).concat(mut ? ['--mut', JSON.stringify(mut)] : []), { encoding: 'utf8', maxBuffer: 64 << 20 });
const base = runOne(null, 0); const b = tot(base.stdout);
if (!b || b.fail || base.status !== 0) { console.log('⛔壊す前の試験が緑でない＝止めました', b); process.exit(2); }
console.log('壊す前：' + b.total + ' 件・緑');
let bad = 0;
M.forEach(([name, a, z], i) => {
  const r = runOne([a, z], i + 1); const x = tot(r.stdout);
  if (r.status === 3) { console.log('  ⛔ ' + name + '：壊す場所が1か所でない'); bad++; return; }
  const good = r.status !== 0 && x && x.fail > 0 && x.total === b.total;
  console.log('  ' + (good ? '\x1b[32m✔\x1b[0m' : '\x1b[31m✘\x1b[0m') + ' ' + name + '：' + (x ? '落ちた ' + x.fail + ' 件・総数 ' + x.total : '集計なし'));
  if (!good) bad++;
});
console.log(bad ? '\x1b[31m赤にならない／総数が変わった壊し ' + bad + ' 件\x1b[0m' : '\x1b[32m壊し ' + M.length + ' 件すべて赤・総数は減らない\x1b[0m');
process.exit(bad ? 1 : 0);
