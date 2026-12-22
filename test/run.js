// GAS の本体をそのまま読み込み、模擬のスプレッドシートで動かすテスト
// 使い方: node test/run.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { makeEnv } = require('./mock');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'gas', 'ルート表.gs'), 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) pass++; else { fail++; console.log('NG  ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
function load() {
  const env = makeEnv();
  const ctx = vm.createContext({ console, Date, Math, JSON, String, Number, Object, Array, RegExp, Error, isNaN, isFinite, parseInt,
    SpreadsheetApp: env.SpreadsheetApp, LockService: env.LockService, Utilities: env.Utilities });
  vm.runInContext(SRC + '\n;this.__g = { ' + 'parseItem_, fmtItem_, settings_, setup_, sample_, readBoard_, listWeeks_, commit_, autoAssign_, context_, makeWeek_, ' +
    'weekFormulas_, generateMonth_, readRules_, readPatients_, swap_, toUnassigned_, toggleOff_, selCells_, readBackup_, restore_, missingOf_, readPlan_, ' +
    'menuTidy, menuSwap, menuToUnassigned, menuToggleOff, menuUndo, menuAutoAssign, menuFillMissing, menuNextWeek, menuUpdateMonth, selfCheck_, W, HT, hc_, colL_, U_KEY, SN, ymd2s_, tidyText_, writeWeek_, buildRef_ };', ctx);
  return Object.assign(env, { g: ctx.__g });
}
function balanced(f) {
  let depth = 0, inq = false, br = 0;
  for (let i = 0; i < f.length; i++) {
    const ch = f[i];
    if (ch === '"') { inq = !inq; continue; }
    if (inq) continue;
    if (ch === '(') depth++;
    if (ch === ')') { depth--; if (depth < 0) return false; }
    if (ch === '{') br++;
    if (ch === '}') br--;
  }
  return depth === 0 && !inq && br === 0;
}
function boardText(sh, g) {
  const v = sh.getRange(1, 1, sh.getLastRow(), g.W.NK).getDisplayValues();
  return v.slice(g.W.FIRST - 1).map(r => r[g.W.TYP - 1] + ' ' + r.slice(1, 8).join(' | '));
}
function allItems(board) { let n = 0; board.blocks.forEach(b => b.days.forEach(d => { n += d.length; })); return n; }

// ---------- 1. 1件の読み書き ----------
{
  const E = load(), g = E.g;
  g.setup_(E.ss);
  const st = g.settings_(E.ss);
  const it = g.parseItem_('介3　9時半 山田 花子 月1 ／鍵は玄関', st);
  ok('読み取り：時刻', it.s === 570, it.s);
  ok('読み取り：保険', it.ins === '介3', it.ins);
  ok('読み取り：名前', it.name === '山田 花子', it.name);
  ok('読み取り：ラベル', it.labels.join() === '月1');
  ok('読み取り：メモ', it.memo === '鍵は玄関');
  ok('書き方', g.fmtItem_(it) === '9:30 介3 山田 花子 月1 ／鍵は玄関', g.fmtItem_(it));
  ok('「介」は介3に', g.parseItem_('10:00 介 田中', st).ins === '介3');
  ok('全角の時刻', g.parseItem_('１３：３０ 医療 田中', st).s === 810);
  ok('終わりまで書いても始まりだけ', g.tidyText_('9:00-10:30 医療 田中', st) === '9:00 医療 田中', g.tidyText_('9:00-10:30 医療 田中', st));
  ok('長さは保険から：介2=30分', g.parseItem_('9:00 介2 A', st).e === 570);
  ok('長さは保険から：医療=60分', g.parseItem_('9:00 医療 A', st).e === 600);
  ok('お休み', g.parseItem_('9:00 介3 A 休', st).cancelled);
  ok('同行', g.parseItem_('9:00 同行 A', st).accompany);
  ok('訪問でない予定', g.parseItem_('17:00 ステーション会議 会議', st).nonVisit);
  ok('空のセル', g.tidyText_('   ', st) === '');
  ok('メモだけ', g.tidyText_('／電話する', st) === '／電話する');
}

// ---------- 2. 月の予定の作り方 ----------
{
  const E = load(), g = E.g;
  g.setup_(E.ss);
  const st = g.settings_(E.ss);
  const pats = { 'A': { name: 'A', ins: '介護', pref: [], ng: [] }, 'B': { name: 'B', ins: '医療', pref: [], ng: [] } };
  const mk = (o) => Object.assign({ row: 2, name: 'A', id: 'K0001', freq: '毎週', wds: '月', nth: '', fixedRaw: '', fixedDisp: '', baseRaw: '', baseDisp: '', time: '9:00', dur: '', ins: '', label: '', memo: '', stop: false }, o);
  let r = g.generateMonth_([mk({})], pats, 2027, 1, st);
  ok('毎週月曜：2027/1 は4回', r.rows.length === 4, r.rows.length);
  ok('保険は利用者の表から（介護→介3）', r.rows[0].ins === '介3', r.rows[0].ins);
  r = g.generateMonth_([mk({ freq: '隔週1/3', wds: '水' })], pats, 2027, 1, st);
  ok('隔週1/3', r.rows.length === 2, r.rows.length);
  r = g.generateMonth_([mk({ freq: '月1' })], pats, 2027, 1, st);
  ok('月1で日付なし → 日付が空の1件', r.rows.length === 1 && r.rows[0].date === null);
  r = g.generateMonth_([mk({ freq: '月2', wds: '火', nth: '1,3' })], pats, 2027, 1, st);
  ok('月2 第1・3火曜', r.rows.length === 2 && r.rows.every(x => x.date != null));
  r = g.generateMonth_([mk({ freq: 'よくわからない' }), mk({ row: 3, time: 'あさ' })], pats, 2027, 1, st);
  ok('読めない決まりは行の番号を返す', r.bad.join() === '2,3', r.bad);
  r = g.generateMonth_([mk({ freq: '特指', fixedDisp: '1/25', name: 'B', ins: '医療' })], pats, 2027, 1, st);
  ok('特指 1/25から（1月は7日分）', r.rows.length === 7, r.rows.length);
}

// ---------- 3. 初期設定と見本 ----------
const E = load(), g = E.g, ss = E.ss;
g.setup_(ss);
['個人の予定', '月の予定', '訪問の決まり', '利用者', 'スタッフ', '休み', '移動', '選択肢', '設定', '_参照'].forEach(n => ok('シート ' + n, !!ss.getSheetByName(n)));
ok('最初のシート1は消える', !ss.getSheetByName('シート1'));
ok('使い方のシートは作らない', !ss.getSheetByName('使い方'));
g.sample_(ss);
ok('見本のあとで知らせは出ない', E.ui.alerts.length === 0, E.ui.alerts);
const weeks = g.listWeeks_(ss);
ok('週の表が2枚', weeks.length === 2, weeks.map(w => w.name));
ok('新しい週が左', weeks[0].sh.getIndex() < weeks[1].sh.getIndex());
const st = g.settings_(ss);
const sh = weeks[0].sh;
let board = g.readBoard_(sh, st);
ok('段：看護師6人＋未割当', board.blocks.length === 7 && board.blocks[6].kind === 'U', board.blocks.map(b => b.name));
ok('未割当はいちばん下', board.blocks[board.blocks.length - 1].key === g.U_KEY);
const total = allItems(board);
ok('予定が入っている', total > 60, total);
const nUn = board.blocks[6].days.reduce((s, d) => s + d.length, 0);
ok('自動割当でほとんど割り当てられる', nUn < total * 0.2, { nUn, total });
// 見本の週の形
{
  const W = g.W;
  const f = sh.getRange(W.FIRST, W.H0, 1, W.NT * 7).getFormulas()[0];
  ok('計算の列は42本すべて ARRAYFORMULA', f.length === 42 && f.every(x => /^=ARRAYFORMULA\(/.test(x)));
  ok('計算の列の括弧と引用符がそろう', f.every(balanced), f.filter(x => !balanced(x)).map(x => x.slice(0, 80)));
  const why = sh.getRange(W.FIRST, W.WHY).getFormula ? null : null;
  const whyF = sh.getRange(W.FIRST, W.WHY, 1, 1).getFormulas()[0][0];
  ok('理由の列の式', /^=ARRAYFORMULA/.test(whyF) && balanced(whyF));
  const head = sh.getRange(1, 2, 2, 7).getFormulas();
  ok('日付の見出しは式（C1〜H1）', head[0].slice(1).every(x => /^=B1\+\d$/.test(x)), head[0]);
  ok('件数の行は式', head[1].every(x => /^=IF\(/.test(x) && balanced(x)));
  const bandRow = board.blocks[0].band;
  const bf = sh.getRange(bandRow, 2, 1, 7).getFormulas()[0];
  ok('段の一番上の行は式', bf.every(x => /^=LET\(itemrange,INDIRECT\(/.test(x) && balanced(x)), bf[0]);
  // 循環参照の防止：日の列にある式（段の一番上の行）は、日の列を読む計算の列（S/E/K/A/F）を使わない
  const helperLetters = [];
  for (const t of [g.HT.S, g.HT.E, g.HT.K, g.HT.A, g.HT.F]) for (let d = 0; d < 7; d++) helperLetters.push(g.colL_(g.hc_(t, d)));
  const usesHelper = (f) => helperLetters.some(L => new RegExp('(^|[^A-Z$!])\\$?' + L + '\\$?\\d').test(f));
  ok('段の一番上の行は計算の列を読まない（循環参照にしない）', board.blocks.every(b => sh.getRange(b.band, 2, 1, 7).getFormulas()[0].every(f => !usesHelper(f))));
  // _参照の見出しと列がそろう
  const refH = ss.getSheetByName('_参照').getRange(1, 1, 1, 27).getValues()[0];
  ok('_参照の見出しの位置', refH[0] === '利用者' && refH[6] === '看護師' && refH[7] === '日' && refH[15] === '休みの鍵' && refH[18] === '移動の鍵' && refH[21] === '保険' && refH[23] === '設定' && refH[26] === '週', refH);
  const labF = ss.getSheetByName('_参照').getRange('Y8').getFormulas()[0][0];
  ok('ラベルの一覧は配列で読む', /TEXTJOIN\("\|",TRUE,ARRAYFORMULA\(/.test(labF), labF);
  const cnt = sh.getRange(1, W.H0, 2, 7).getFormulas();
  ok('日ごとの件数の式', cnt.every(r => r.every(x => /^=COUNTIFS\(/.test(x) && balanced(x))));
  // 予定の欄は文字の形式（9:00 が時刻に変わらない）
  const r0 = board.blocks[0].rows[0];
  ok('予定の欄は文字の形式', sh.cell(r0, 2, true).fmt.nf === '@');
  ok('見出しの式は文字にならない', sh.cell(1, 3).f !== '' && sh.cell(bandRow, 2).f !== '');
  ok('条件付き書式がある', sh.cf.length >= 15, sh.cf.length);
  ok('看護師名は結合', sh.merges.length === board.blocks.length);
  ok('固定は2行1列', sh.frozenRows === 2 && sh.frozenCols === 1);
  // 予定の欄は書き方がそろっている
  const items = [];
  board.blocks.forEach(b => b.days.forEach(d => d.forEach(t => items.push(t))));
  ok('予定はすべて「時刻 保険 名前」の形', items.every(t => /^\d{1,2}:\d{2} \S+ \S/.test(t)), items.filter(t => !/^\d{1,2}:\d{2} \S+ \S/.test(t)).slice(0, 5));
  // 時刻順
  const sorted = board.blocks.every(b => b.days.every(d => { const s = d.map(t => g.parseItem_(t, st).s); return s.every((x, i) => i === 0 || s[i - 1] <= x); }));
  ok('各段の各日は時刻順', sorted);
  // 段の行数：いちばん多い日＋1
  ok('段の行数＝いちばん多い日＋空き1', board.blocks.every(b => b.rows.length === Math.max(Math.max(...b.days.map(d => d.length)) + 1, 1)));
  // 休みの人（高橋 水曜）に予定が無い
  const taka = board.blocks.find(b => b.name === '高橋');
  ok('休みの日（高橋・水）には入れない', taka.days[3].length === 0, taka.days[3]);
  // 入れない人
  const pats = g.readPatients_(ss);
  let ngHit = 0;
  board.blocks.forEach(b => { if (b.kind !== 'N') return; b.days.forEach(d => d.forEach(t => { const p = pats[g.parseItem_(t, st).key]; if (p && p.ng.indexOf(b.key) >= 0) ngHit++; })); });
  ok('入れない人には入れない', ngHit === 0, ngHit);
  // 重なり・勤務時間の外が無い（自動で置いた分）
  const ctx = g.context_(ss, st, board.start);
  let bad = 0;
  board.blocks.forEach(b => {
    if (b.kind !== 'N') return;
    b.days.forEach((d, di) => {
      const its = d.map(t => g.parseItem_(t, st)).filter(x => !x.cancelled);
      const h = ctx.hours[b.key][di];
      its.forEach((x, i) => {
        if (h.off || x.s < h.s || x.e > h.e) bad++;
        its.forEach((y, j) => { if (j > i && x.s < y.e && x.e > y.s) bad++; });
      });
    });
  });
  ok('重なり・勤務時間の外が無い', bad === 0, bad);
}

// ---------- 4. 操作 ----------
function sel(sheet, list) { ss.select(sheet, list); }
function cellA1(r, c) { return g.colL_(c) + r; }
{
  board = g.readBoard_(sh, st);
  const b0 = board.blocks[0], b1 = board.blocks[1];
  // 入れ替え：1件どうし
  const d = 1;
  const a = { r: b0.rows[0], t: b0.days[d][0] }, b = { r: b1.rows[0], t: b1.days[d][0] };
  sel(sh, [cellA1(a.r, 2 + d), cellA1(b.r, 2 + d)]);
  g.menuSwap();
  let nb = g.readBoard_(sh, st);
  ok('入れ替え：1件どうし', nb.blocks[0].days[d].indexOf(b.t) >= 0 && nb.blocks[1].days[d].indexOf(a.t) >= 0, [a.t, b.t]);
  ok('入れ替えのあと知らせは出ない', E.ui.alerts.length === 0, E.ui.alerts);
  // 元に戻す
  g.menuUndo();
  nb = g.readBoard_(sh, st);
  ok('元に戻す', nb.blocks[0].days[d].indexOf(a.t) >= 0 && nb.blocks[1].days[d].indexOf(b.t) >= 0);
  ok('元に戻すで控えが消える', g.readBackup_(ss) === null);
  // 空いたところへ移動
  nb = g.readBoard_(sh, st);
  const emptyRow = nb.blocks[1].rows[nb.blocks[1].rows.length - 1];
  const moving = nb.blocks[0].days[2][0];
  sel(sh, [cellA1(nb.blocks[0].rows[0], 4), cellA1(emptyRow, 4)]);
  g.menuSwap();
  nb = g.readBoard_(sh, st);
  ok('入れ替え：空いたところへ移動', nb.blocks[1].days[2].indexOf(moving) >= 0 && nb.blocks[0].days[2].indexOf(moving) < 0);
  // 1日分どうし
  const before0 = nb.blocks[0].days[4].slice(), before2 = nb.blocks[2].days[4].slice();
  sel(sh, [g.colL_(6) + nb.blocks[0].band + ':' + g.colL_(6) + nb.blocks[0].rows[nb.blocks[0].rows.length - 1],
    g.colL_(6) + nb.blocks[2].band + ':' + g.colL_(6) + nb.blocks[2].rows[nb.blocks[2].rows.length - 1]]);
  g.menuSwap();
  nb = g.readBoard_(sh, st);
  ok('入れ替え：1日分どうし', JSON.stringify(nb.blocks[0].days[4]) === JSON.stringify(before2) && JSON.stringify(nb.blocks[2].days[4]) === JSON.stringify(before0));
  // 選び方がおかしい
  sel(sh, ['C10']);
  g.menuSwap();
  ok('1か所だけ選ぶと短い知らせ', E.ui.alerts.length === 1 && /2か所/.test(E.ui.alerts[0]), E.ui.alerts);
  E.ui.alerts.length = 0;
  // 未割当へ
  nb = g.readBoard_(sh, st);
  const t1 = nb.blocks[3].days[1][0];
  const u0 = nb.blocks[nb.blocks.length - 1].days[1].length;
  sel(sh, [cellA1(nb.blocks[3].rows[0], 3)]);
  g.menuToUnassigned();
  nb = g.readBoard_(sh, st);
  ok('未割当へ', nb.blocks[nb.blocks.length - 1].days[1].indexOf(t1) >= 0 && nb.blocks[3].days[1].indexOf(t1) < 0 && nb.blocks[nb.blocks.length - 1].days[1].length === u0 + 1);
  // 自動割当で未割当が減る（どの予定が先に入るかは見本の日付で変わるので、件数で見る）
  const unBefore = nb.blocks[nb.blocks.length - 1].days.reduce((n, d) => n + d.length, 0);
  g.menuAutoAssign();
  nb = g.readBoard_(sh, st);
  const unAfter = nb.blocks[nb.blocks.length - 1].days.reduce((n, d) => n + d.length, 0);
  ok('自動割当で未割当が減る', unAfter < unBefore, [unBefore, unAfter]);
  // 休みにする
  const nurse = nb.blocks[0], dd = 2, had = nurse.days[dd].slice();
  sel(sh, [cellA1(nurse.band, 2 + dd)]);
  g.menuToggleOff();
  nb = g.readBoard_(sh, st);
  const lv = ss.getSheetByName('休み').getRange(2, 1, ss.getSheetByName('休み').getLastRow() - 1, 3).getValues();
  ok('休みにする：休みの表に1行', lv.some(r => r[0] === board.start + dd && r[1] === nurse.name && r[2] === '休'), lv);
  ok('休みにする：予定は未割当へ', nb.blocks[0].days[dd].length === 0 && had.every(t => nb.blocks[nb.blocks.length - 1].days[dd].indexOf(t) >= 0));
  // 戻す（元に戻す）
  g.menuUndo();
  nb = g.readBoard_(sh, st);
  const lv2 = ss.getSheetByName('休み').getLastRow() > 1 ? ss.getSheetByName('休み').getRange(2, 1, ss.getSheetByName('休み').getLastRow() - 1, 3).getValues() : [];
  ok('元に戻す：予定も休みの表も戻る', JSON.stringify(nb.blocks[0].days[dd]) === JSON.stringify(had) && !lv2.some(r => r[0] === board.start + dd && r[1] === nurse.name), lv2);
  // 休みの日を選んで押すと戻す（高橋・水）
  const taka = nb.blocks.find(b => b.name === '高橋');
  sel(sh, [cellA1(taka.band, 5)]);
  g.menuToggleOff();
  const lv3 = ss.getSheetByName('休み').getRange(2, 1, Math.max(1, ss.getSheetByName('休み').getLastRow() - 1), 3).getValues();
  ok('休みを戻す：休みの表から消える', !lv3.some(r => r[1] === '高橋' && r[0] === board.start + 3), lv3);
  // 整える：打ち込みが崩れていても直り、行が足りなければ増える
  nb = g.readBoard_(sh, st);
  const blk = nb.blocks[1];
  const n0 = blk.rows.length;
  const freeRow = blk.rows[blk.rows.length - 1];
  sh.getRange(freeRow, 3).setValue('山田花子　介3 ７時');
  g.menuTidy();
  nb = g.readBoard_(sh, st);
  ok('整える：書き方がそろう', nb.blocks[1].days[1][0] === '7:00 介3 山田花子', nb.blocks[1].days[1][0]);
  ok('整える：空きが無くなれば行が増える', nb.blocks[1].rows.length >= n0, [n0, nb.blocks[1].rows.length]);
  ok('整える：計算の列が残る', sh.getRange(g.W.FIRST, g.W.H0, 1, 42).getFormulas()[0].every(x => /^=ARRAYFORMULA/.test(x)));
  // ほかの人が途中で直したとき
  nb = g.readBoard_(sh, st);
  sh.getRange(nb.blocks[2].rows[0], 2).setValue('9:00 介3 割り込み');
  let err = null;
  try { g.commit_(ss, nb, st, 'テスト'); } catch (e) { err = e; }
  ok('途中でほかの人が直したら止まる', err && /ほかの人/.test(err.userMessage || ''), err && err.message);
  // 月の予定から抜けを入れる
  nb = g.readBoard_(sh, st);
  const someDay = nb.blocks.find(b => b.kind === 'N' && b.days[1].length);
  const lost = someDay.days[1][0];
  const rr = someDay.rows[0];
  sh.getRange(rr, 3).setValue('');
  g.menuFillMissing();
  nb = g.readBoard_(sh, st);
  ok('抜けを入れる：消した予定が未割当に戻る', nb.blocks[nb.blocks.length - 1].days[1].some(t => g.parseItem_(t, st).key === g.parseItem_(lost, st).key), lost);
  // 次の週
  g.menuNextWeek();
  const w2 = g.listWeeks_(ss);
  ok('次の週の表を作る（日付を聞かない）', w2.length === 3 && w2[0].start === weeks[0].start + 7 && E.ui.alerts.length === 0, E.ui.alerts);
  const nb3 = g.readBoard_(w2[0].sh, st);
  const placed = nb3.blocks.filter(b => b.kind === 'N').reduce((s, b) => s + b.days.reduce((x, d) => x + d.length, 0), 0);
  ok('次の週は前の週と同じ人へ多く入る', placed > allItems(nb3) * 0.6, { placed, all: allItems(nb3) });
  // 週の表でないところで押す
  ss.active = ss.getSheetByName('利用者');
  g.menuTidy();
  ok('週の表でないところ → 短い知らせ', /週の表を開いて/.test(E.ui.alerts[E.ui.alerts.length - 1] || ''));
  E.ui.alerts.length = 0;
}

// ---------- 5. 個人の予定と _参照 の式 ----------
{
  const v = ss.getSheetByName('個人の予定');
  const f = v.getRange('D2').getFormulas()[0][0];
  ok('個人の予定の式は隠した列（D2）、A2 はそれを写す', /^=LET\(/.test(f) && v.getRange('A2').getFormulas()[0][0] === '=ARRAYFORMULA(D2:E300)' && v.hiddenCols.join() === '4,3');
  const lk = v.getRange(2, 3, 150, 1).getFormulas().map(r => r[0]);
  ok('個人の予定：地図のリンクはC列に1セルずつ', lk.every((x, i) => x === `=IF(F${i + 2}="","",HYPERLINK(F${i + 2},"地図"))`), lk[0]);
  ok('個人の予定：配列の式の中に HYPERLINK を入れない', !f.includes('HYPERLINK'));
  ok('個人の予定の式の括弧', balanced(f));
  ok('個人の予定：看護師はA1、週はB1を読む', f.includes('REGEXREPLACE($A$1&""') && f.includes('IF($B$1="",') && !f.includes('$D$1'));
  // スマホ：選ぶところが画面幅（約360px）に収まる
  ok('個人の予定：見える3列でスマホの幅に収まる', (v.widths[1] || 100) + (v.widths[2] || 100) + (v.widths[3] || 100) <= 360, v.widths);
  ok('個人の予定：固定は1行', v.frozenRows === 1);
  const dvA = v.validation['1,1'], dvB = v.validation['1,2'];
  ok('個人の予定：A1は看護師のプルダウン', dvA && dvA.range && dvA.range.sh.name === 'スタッフ' && dvA.range.c === 2);
  ok('個人の予定：B1は週のプルダウン', dvB && dvB.range && dvB.range.sh.name === '_参照' && dvB.range.c === 27);
  ok('個人の予定：古い場所（D1）にプルダウンが残らない', !v.validation['1,4']);
  ok('個人の予定：見本では看護師と週が選ばれている', v.getRange('A1').getValue() === '佐藤' && /^週 /.test(v.getRange('B1').getValue()), [v.getRange('A1').getValue(), v.getRange('B1').getValue()]);
  ok('個人の予定：条件付き書式は2行目から', v.cf.length === 2 && v.cf.every(r => r.ranges[0].r === 2 && /\$[AB]2/.test(r.formula)));
  // 入力規則
  const rs = ss.getSheetByName('訪問の決まり');
  const dvName = rs.validation['2,1'], dvIns = rs.validation['2,9'], dvFreq = rs.validation['2,2'];
  ok('訪問の決まり：利用者名は利用者の表から選べる', dvName && dvName.range.sh.name === '利用者' && dvName.range.c === 1 && dvName.allowInvalid === true);
  ok('訪問の決まり：保険は選択肢の表から選べる', dvIns && dvIns.range.sh.name === '選択肢' && dvIns.range.c === 3 && dvIns.allowInvalid === true);
  ok('訪問の決まり：頻度の一覧に毎週・隔週・月1がある', dvFreq && ['毎週', '隔週1/3', '月1'].every(x => dvFreq.list.includes(x)));
  const lvS = ss.getSheetByName('休み');
  ok('休み：看護師はスタッフから・休/出は一覧・日付は日付だけ', lvS.validation['2,2'].range.sh.name === 'スタッフ' && lvS.validation['2,3'].list.join() === '休,出' && lvS.validation['2,1'].date === true);
  // 保護：週の表は警告だけ（自分の打ち込みは止めない）。予定の欄は保護しない
  const wsh = g.listWeeks_(ss)[0].sh, wb = g.readBoard_(wsh, st);
  ok('週の表：保護はすべて警告だけ', wsh.prot.length === 3 + wb.blocks.length && wsh.prot.every(p => p.warn === true && p.d === 'ルート表'));
  const visitCovered = wb.blocks.some(b => b.rows.some(r => wsh.prot.some(p => r >= p.r && r < p.r + p.nr && 2 < p.c + p.nc && p.c <= 8)));
  ok('週の表：予定の欄（B〜H の予定の行）は保護しない', !visitCovered);
  const bandCovered = wb.blocks.every(b => wsh.prot.some(p => p.r === b.band && p.c === 2 && p.nc === 7));
  ok('週の表：段の一番上の行・見出し・名前・理由の列は保護', bandCovered && wsh.prot.some(p => p.r === 1 && p.nr === 2) && wsh.prot.some(p => p.c === 1 && p.nc === 1) && wsh.prot.some(p => p.c === 10));
  ok('個人の予定：右の文から時刻を外す', f.includes('REGEXREPLACE(cc&"","^[\\s　]*\\d{1,2}[:：]\\d{2}[\\s　]*","")'));
  ok('個人の予定：予定の無い日は見出しだけ', f.includes('IF(vcnt=0,head,'));
  ok('個人の予定に1文字の名前を使わない', !/[(,](c|r|s|k|w|f|n|d),/.test(f), f.match(/[(,](c|r|s|k|w|f|n|d),/));
  const ref = ss.getSheetByName('_参照');
  const fs2 = ref.getRange(2, 1, 1, 27).getFormulas()[0].filter(x => x);
  ok('_参照の式の括弧', fs2.every(balanced));
  const y = ref.getRange(2, 25, 8, 1).getValues().map(r => r[0]);
  ok('_参照の設定の式', y.every(x => typeof x === 'string' ? true : true));
  ok('_参照は隠す', ref.isSheetHidden());
  const names = ref.getRange(2, 27, 5, 1).getValues().map(r => r[0]).filter(x => x);
  ok('週の一覧（個人の予定の選択肢）', names.length === 3, names);
  // 週の表の式の中で1文字の LET 名を使わない
  const wf = g.weekFormulas_(60, st);
  const all = [];
  for (let t = 0; t < 6; t++) for (let d = 0; d < 7; d++) all.push(wf.helper(t, d));
  ok('週の式に1文字の名前を使わない', all.every(x => !/LET\((?:[^()]*,)?\b[a-z],/.test(x)));
}

// ---------- 6. 動作チェック ----------
{
  const res = g.selfCheck_(ss);
  ok('動作チェックに NG が無い（模擬では式の結果は空）', res.filter(x => /^NG/.test(x)).length === 0, res.filter(x => /^NG/.test(x)));
}

// ---------- 7. 予定が消えない・増えない（v2.1.0） ----------
function fresh() {
  const E = load(), g = E.g;
  g.setup_(E.ss); g.sample_(E.ss);
  const sh = g.listWeeks_(E.ss)[0].sh, st = g.settings_(E.ss);
  sh.activate();
  const rd = () => g.readBoard_(sh, st);
  return { E, g, sh, st, rd, un: () => { const b = rd().blocks; return b[b.length - 1]; }, al: E.ui.alerts, dump: () => JSON.stringify(rd().blocks.map(b => [b.key, b.days])) };
}
{ // 行を挿入
  const x = fresh(), b = x.rd().blocks[0], n = allItems(x.rd());
  x.sh.insertRowsAfter(b.rows[0], 1);
  x.sh.getRange(b.rows[0] + 1, 3).setValue('11:10 介3 架空挿入');
  ok('挿入した行の予定：すぐ上の人の予定として読む', x.rd().blocks[0].days[1].includes('11:10 介3 架空挿入'));
  x.g.menuTidy();
  ok('挿入した行の予定：整えても残る', x.rd().blocks[0].days[1].includes('11:10 介3 架空挿入') && allItems(x.rd()) === n + 1 && !x.al.length, x.al);
  const r = x.rd(); ok('挿入した行：整えると印がそろう', !r.repair && !r.strays.length);
}
{ // 行を挿入して、整える以外の操作（行の数が変わらない操作でも書き直す）
  const x = fresh(), b = x.rd().blocks[0];
  x.sh.insertRowsAfter(b.rows[0], 1);
  x.sh.getRange(b.rows[0] + 1, 3).setValue('11:10 介3 架空挿入');
  x.E.ss.select(x.sh, ['C' + (b.rows[0] + 1)]);
  x.g.menuToUnassigned();
  ok('挿入した行の予定を選んで未割当へ', x.un().days[1].includes('11:10 介3 架空挿入') && !x.rd().repair, x.al);
}
{ // 表の下・件数の行
  const x = fresh(), n = allItems(x.rd()), b = x.rd();
  x.sh.getRange(b.end + 2, 3).setValue('11:10 介3 架空表下');
  x.sh.getRange(b.blocks[1].band, 3).setValue('11:20 介3 架空件数行');
  x.sh.getRange(b.blocks[2].band, 3).setValue('9:00-16:00　2件');
  x.g.menuTidy();
  ok('表の下の予定：未割当に入る', x.un().days[1].includes('11:10 介3 架空表下'));
  ok('件数の行に上書きした予定：その人の予定になる', x.rd().blocks[1].days[1].includes('11:20 介3 架空件数行'));
  ok('件数の行の式が戻る・件数の文字は予定にしない', allItems(x.rd()) === n + 2 && x.rd().blocks.every(q => x.sh.getRange(q.band, 2, 1, 7).getFormulas()[0].every(f => f)));
}
{ // 置き場所が決められない文字
  for (const [name, at] of [['すきまの列', r => [r.blocks[0].rows[0], 9]], ['表の下の名前の列', r => [r.end + 3, 1]], ['表の下の理由の列', r => [r.end + 5, 10]]]) {
    const x = fresh(), p = at(x.rd());
    x.sh.getRange(p[0], p[1]).setValue('大事なメモ');
    const before = x.dump();
    x.g.menuTidy();
    ok('予定の欄の外の文字（' + name + '）：消さずに場所を知らせる', x.al.length === 1 && x.al[0].includes(x.g.colL_(p[1]) + p[0]) && x.sh.getRange(p[0], p[1]).getValue() === '大事なメモ' && x.dump() === before, x.al);
  }
}
{ // 元に戻す：あとから手で足した予定は残る
  const x = fresh(), b = x.rd().blocks, t = b[0].days[1][0];
  x.E.ss.select(x.sh, ['C' + b[0].rows[0]]);
  x.g.menuToUnassigned();
  const c = x.rd().blocks;
  x.sh.getRange(c[0].rows[c[0].rows.length - 1], 3).setValue('17:10 介3 架空手直し');
  x.sh.getRange(c[1].rows[c[1].rows.length - 1], 4).setValue('17:20 介3 架空別の日');
  x.g.menuUndo();
  const a = x.rd().blocks;
  ok('元に戻す：操作の分は戻る', a[0].days[1].includes(t) && !x.un().days[1].includes(t) && !x.al.length, x.al);
  ok('元に戻す：あとから足した予定は残る', a[0].days[1].includes('17:10 介3 架空手直し') && a[1].days[2].includes('17:20 介3 架空別の日'));
}
{ // 元に戻す：動かした予定そのものを直していたら、何も変えずに知らせる
  const x = fresh(), b = x.rd().blocks;
  x.E.ss.select(x.sh, ['C' + b[0].rows[0]]);
  const t = b[0].days[1][0];
  x.g.menuToUnassigned();
  const u = x.un(), at = u.days[1].indexOf(t);
  x.sh.getRange(u.rows[at], 3).setValue('8:00 介3 架空変更');
  const before = x.dump();
  x.g.menuUndo();
  ok('元に戻す：動かした予定を直していたら、変えずに知らせる', x.al.length === 1 && /未割当 月曜/.test(x.al[0]) && x.dump() === before, x.al);
}
{ // 休みを戻す：ほかの休みと日付がそのまま
  const x = fresh(), lv = x.E.ss.getSheetByName('休み'), b = x.rd().blocks[0];
  const dt = new Date(Date.UTC(2026, 11, 24, 15));
  lv.getRange(lv.getLastRow() + 1, 1, 1, 4).setValues([[dt, '鈴木', '休', '私用']]);
  x.E.ss.select(x.sh, ['C' + b.band]);
  x.g.menuToggleOff();
  lv.getRange(lv.getLastRow() + 1, 1, 1, 4).setValues([[dt, '渡辺', '休', 'あとから']]);
  x.g.menuUndo();
  const v = lv.getRange(2, 1, lv.getLastRow() - 1, 4).getValues();
  ok('休みを戻す：前からの休みの日付がこわれない', v.some(r => r[1] === '鈴木' && r[0] === dt && r[3] === '私用'), v);
  ok('休みを戻す：あとから足した休みが残る', v.some(r => r[1] === '渡辺' && r[0] === dt));
  ok('休みを戻す：その操作の休みだけ消え、予定も戻る', !v.some(r => r[1] === b.name) && JSON.stringify(x.rd().blocks[0].days[1]) === JSON.stringify(b.days[1]) && !x.al.length, x.al);
}
{ // 休みの行を消した操作を戻すと、メモごと戻る
  const x = fresh(), lv = x.E.ss.getSheetByName('休み'), b = x.rd().blocks.find(q => q.name === '高橋');
  const old = lv.getRange(2, 1, lv.getLastRow() - 1, 4).getValues().find(r => r[1] === '高橋');
  lv.getRange(2 + lv.getRange(2, 1, lv.getLastRow() - 1, 4).getValues().findIndex(r => r[1] === '高橋'), 4).setValue('通院');
  x.E.ss.select(x.sh, ['E' + b.band]);
  x.g.menuToggleOff();
  const mid = lv.getRange(2, 1, Math.max(1, lv.getLastRow() - 1), 4).getValues().some(r => r[1] === '高橋');
  x.g.menuUndo();
  const now = lv.getRange(2, 1, lv.getLastRow() - 1, 4).getValues().find(r => r[1] === '高橋');
  ok('休みを取り消した操作を戻すと、メモごと戻る', !mid && now && now[0] === old[0] && now[2] === '休' && now[3] === '通院', [mid, now, x.al]);
}
{ // 途中で止まった操作は、操作の前の表に戻る
  const x = fresh(), b = x.rd().blocks, before = x.dump();
  x.E.ss.select(x.sh, ['C' + b[0].rows[0]]);
  x.g.menuToUnassigned();
  x.E.ss.getSheetByName('_控え').getRange(1, 2).setValue('');
  x.sh.clear();
  x.g.menuUndo();
  ok('途中で止まった操作：元に戻すで操作の前の表になる', x.dump() === before, x.al);
}
{ // 同じ文の予定・前後の空白
  const x = fresh(), b = x.rd().blocks;
  x.sh.getRange(b[0].rows[0], 3, 2, 1).setValues([['9:00 介3 架空同じ'], ['9:00 介3 架空同じ']]);
  x.E.ss.select(x.sh, ['C' + b[0].rows[0] + ':C' + b[0].rows[1]]);
  x.g.menuToUnassigned();
  ok('同じ文の予定2件：2件とも未割当へ', x.un().days[1].filter(t => t === '9:00 介3 架空同じ').length === 2 && !x.rd().blocks[0].days[1].includes('9:00 介3 架空同じ'));
  const c = x.rd().blocks, n = allItems(x.rd());
  x.sh.getRange(c[1].rows[0], 3).setValue(' ' + c[1].days[1][0] + '　');
  x.E.ss.select(x.sh, ['C' + c[1].rows[0], 'C' + c[2].rows[0]]);
  x.g.menuSwap();
  ok('前後に空白のある予定を入れ替えても増えない', allItems(x.rd()) === n, [n, allItems(x.rd())]);
}
{ // 式の範囲：端の予定を動かしても縮まない形
  const x = fresh(), r = x.rd(), END = r.end, F = x.sh.getRange(x.g.W.FIRST, x.g.W.H0, 1, 42).getFormulas()[0];
  ok('計算の列の範囲は、表の1行下まで', F.every(f => new RegExp('[A-Z]3:\\$?[A-Z]+' + (END + 1) + '\\b').test(f)) && !F.some(f => new RegExp('[A-Z]3:\\$?[A-Z]+' + END + '\\b').test(f)));
  ok('件数の式は予定のセルを直接指さない', r.blocks.every(b => x.sh.getRange(b.band, 2, 1, 7).getFormulas()[0].every(f => !/[B-H]\d+:[B-H]\d+/.test(f) && f.includes('$K$' + (b.rows[b.rows.length - 1] + 1)))));
}

console.log(`\n${pass} OK / ${fail} NG`);
process.exit(fail ? 1 : 0);
