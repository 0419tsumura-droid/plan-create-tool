// 模擬環境で見本を作り、シートの中身（値・式・書式・条件付き書式）を JSON に書き出す
// 使い方: node test/export.js 出力.json   （test/to_xlsx.py で xlsx にする）
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { makeEnv } = require('./mock');
const env = makeEnv();
const ctx = vm.createContext({ console, SpreadsheetApp: env.SpreadsheetApp, LockService: env.LockService, Utilities: env.Utilities });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'gas', 'ルート表.gs'), 'utf8') +
  ';this.g={setup_,sample_,listWeeks_,readBoard_,settings_,writeWeek_,arrange_,commit_,colL_,W,HT,hc_};', ctx);
const g = ctx.g, ss = env.ss;
g.setup_(ss); g.sample_(ss);
const st = g.settings_(ss);
// わざと引っかかる予定を足す（式の判定を本物で確かめるため）
const wk = g.listWeeks_(ss)[0];
const board = g.readBoard_(wk.sh, st);
const nb = (n) => board.blocks.find(b => b.name === n);
nb('佐藤').days[1].push('9:15 介3 架空の人');          // 名前が無い X ＋ 重なり R
nb('鈴木').days[2].push('19:00 医療 松本茂');           // 勤務時間外 H
nb('高橋').days[3].push('10:00 介3 山口ハル');          // 休みの日 O
nb('伊藤').days[6].push('あさ 介2 井上幸子');           // 時刻? Z
nb('田中').days[4].push('9:00 介3 森正雄 休');          // お休み（取り消し線）
nb('田中').days[4].push('9:00 同行 森正雄');            // 同行（同じ利用者でも P にしない）
const addrSh = ss.getSheetByName('利用者');
for (let r = 2; r <= addrSh.getLastRow(); r++) addrSh.getRange(r, 4).setValue('東京都千代田区丸の内' + (r % 3 + 1) + '丁目'); // 地図のリンクを確かめるため（架空の割り当て）
g.commit_(ss, board, st, 'テスト', true);
const out = { sheets: [] };
for (const sh of ss.sheets) {
  if (sh.name === '_控え') continue;
  let lastR = 0, lastC = 0;
  for (const [k, x] of sh.cells) { const [r, c] = k.split(',').map(Number); if (x.f || (x.v !== '' && x.v !== null)) { lastR = Math.max(lastR, r); lastC = Math.max(lastC, c); } }
  const limR = Math.max(lastR + 3, 10);
  const cells = [];
  for (const [k, x] of sh.cells) {
    const [r, c] = k.split(',').map(Number);
    if (r > limR) continue;
    const e = { r, c };
    if (x.f) e.f = x.f; else if (x.v !== '' && x.v !== null && x.v !== undefined) e.v = x.v;
    if (Object.keys(x.fmt).length) e.fmt = x.fmt;
    if (e.f || e.v !== undefined || e.fmt) cells.push(e);
  }
  const cf = sh.cf.map(r => ({ formula: r.formula, bg: r.bg, fg: r.fg, bold: r.bold, italic: r.italic, strike: r.strike,
    ranges: r.ranges.map(q => g.colL_(q.c) + q.r + ':' + g.colL_(q.c + q.nc - 1) + (q.r + q.nr - 1)) }));
  out.sheets.push({ name: sh.name, hidden: sh.hidden, frozenRows: sh.frozenRows, frozenCols: sh.frozenCols, widths: sh.widths, heights: sh.heights,
    merges: sh.merges, hiddenCols: sh.hiddenCols || null, cells, cf, lastR, lastC });
}
const w = g.readBoard_(wk.sh, st);
out.check = { week: wk.sh.getName(), start: w.start, blocks: w.blocks.map(b => ({ name: b.name, band: b.band, rows: b.rows })) };
fs.writeFileSync(process.argv[2] || 'export.json', JSON.stringify(out));
console.log(out.sheets.map(s => s.name + ' ' + s.cells.length).join('\n'));
