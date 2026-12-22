/**
 * 訪問看護ルート表（スプレッドシート版） v2.1.0
 *
 * 入れ方（最初の1回だけ・パソコンで）
 *  1. 新しいスプレッドシートを開き、「拡張機能」→「Apps Script」
 *  2. 最初から入っている文字を消して、このファイルの中身を全部貼り付けて保存（Ctrl+S）
 *  3. （近道を使うとき）「プロジェクトの設定」→「appsscript.json をエディタで表示」にチェック →
 *     appsscript.json の中身を、同じフォルダの appsscript.json に置き換えて保存
 *  4. スプレッドシートを開き直し、メニュー「ルート表」→「管理」→「初期設定」
 *     （最初の1回だけ Google の許可の画面が出ます）
 *
 * 決まり
 *  ・ふだんの書き換え（打つ・貼る・ドラッグ・消す）ではスクリプトは動かない。色と印は数式と条件付き書式
 *  ・スクリプトはメニュー（または近道）を押したときだけ動く。うまくいったときは何も出さない
 *  ・画面に説明を置かない。使い方はマニュアル（docs/マニュアル.md）
 */

// ===================== 決まった値 =====================
const VERSION = '2.1.0';
const MENU = 'ルート表';
const SN = {
  plan: '月の予定', rules: '訪問の決まり', pats: '利用者', staff: 'スタッフ', leave: '休み', travel: '移動',
  choice: '選択肢', conf: '設定', view: '個人の予定', log: '_操作ログ', backup: '_控え', ref: '_参照'
};
const PROTECT_TAG = 'ルート表';
const U_KEY = '#未割当';

// 週の表：A=看護師名、B〜H=日〜土（1件＝1セル）、I=すきま、J=印の理由、K〜M=段の情報（隠す）、
// N〜BC=計算の列（隠す）：勤務・開始・終了・利用者・エリア・印 を7日ずつ
const W = { FIRST: 3, D0: 2, SP: 9, WHY: 10, BLK: 11, TYP: 12, NK: 13, H0: 14, NT: 6, EXTRA_ROWS: 40 };
W.NCOL = W.H0 + W.NT * 7 - 1;
const HT = { W: 0, S: 1, E: 2, K: 3, A: 4, F: 5 };
function hc_(t, d) { return W.H0 + t * 7 + d; }
const SIZE = { name: 28, day: 150, sp: 8, why: 170, helper: 40, rowH: 22, bandH: 18, headH: 24, countH: 18 };

const DAYJ = '日月火水木金土';
const C = {
  head: '#e2e8f0', headText: '#0f172a', countBg: '#f8fafc', sub: '#5f6368', faint: '#9aa0a6',
  band: '#eef1f5', bandOff: '#d5d8dc', rule: '#9aa0a6', nameBg: '#eef1f5', uBg: '#fef7e0', uText: '#b06000', uCell: '#fffbeb',
  offCell: '#e8eaed', cancelBg: '#f1f3f4', red: '#f4c7c3', redText: '#a50e0e', yellow: '#fcd34d', yellowText: '#78350f', why: '#a50e0e',
  today: '#1a73e8', todayCell: '#f5f9ff', sun: '#d93025', sat: '#1a73e8',
  med: '#dbeafe', care: '#ffedd5', other: '#eceff1', nonVisit: '#f1f3f4'
};
// ラベルの色（HTML版の看護師板・いまの手書きの表と同じ決まり）
const LABEL_LOOK = [
  ['月1|2ヶ月', '#fff59d', '#d93025'], ['月2', '#fff59d', '#039be5'], ['決定', '#fff59d', ''],
  ['3ヶ月', '#d9ead3', '#e8710a'], ['特指', '#ccffff', '']
];
const DEFAULT_CHOICES = {
  labels: ['隔週', '月1', '月2', '2ヶ月', '3ヶ月', '特指', '臨時', '決定', '休', '会議', '研修', 'カンファ', '事務'],
  ins: [['予2', '予', 30], ['予3', '予', 60], ['介2', '介', 30], ['介3', '介', 60], ['医療', '医', 60], ['精神', '精', 30],
    ['同行', '', 60], ['サ担', '', 30], ['他', '', 60]]
};
const CONF_DEFAULT = [
  ['ふだんの勤務時間', '9:00-18:00'], ['午後の始まり', '13:00'], ['午前の上限（自動割当）', 3], ['午後の上限（自動割当）', 4],
  ['空けておく行の数', 1], ['最低の空き（分）', 15], ['同じエリアの移動（分）', 10], ['違うエリアの移動（分）', 20],
  ['移動の余裕（分）', 30], ['時間が無いときの所要分', 60], ['訪問でない予定のラベル', '会議,研修,カンファ,事務,サ担'],
  ['前の週と同じ看護師に入れる', 'する'], ['さかのぼる週の数', 5]
];
const HEADERS = {
  pats: ['利用者名', '保険', 'エリア', '住所', '担当希望', '入れない人', '開始日', '終了日', '緊急', '連絡先', 'キーボックス', 'メモ'],
  staff: ['表示順', '氏名', '日', '月', '火', '水', '木', '金', '土', '開始日', '終了日', 'メモ'],
  leave: ['日付', '看護師', '休/出', 'メモ'],
  rules: ['利用者名', '頻度', '曜日', '第何週', '固定日', '基準月', '時刻', '所要分', '保険', 'ラベル', 'メモ', '休止', '決まりID'],
  plan: ['月', '日付', '利用者名', 'ラベル', '保険', '時間', 'メモ', '元'],
  travel: ['エリア', 'エリア', '分'],
  choice: ['ラベル', '', '保険', '種類', '所要分'],
  conf: ['項目', '値']
};
const VIEW_LINKS = 150; // 個人の予定で地図のリンクを置く行の数
let TZ_ = 'Asia/Tokyo';

// ===================== メニュー =====================
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu(MENU)
    .addItem('次の週の表を作る', 'menuNextWeek')
    .addItem('未割当を自動で割り当てる', 'menuAutoAssign')
    .addItem('整える（時刻順に並べる）', 'menuTidy')
    .addSeparator()
    .addItem('選んだ2つを入れ替える', 'menuSwap')
    .addItem('選んだ予定を未割当へ', 'menuToUnassigned')
    .addItem('選んだ日を休みにする／戻す', 'menuToggleOff')
    .addSeparator()
    .addItem('月の予定から抜けを入れる', 'menuFillMissing')
    .addItem('元に戻す（直前の操作）', 'menuUndo')
    .addSeparator()
    .addSubMenu(ui.createMenu('管理')
      .addItem('月の予定を更新する', 'menuUpdateMonth')
      .addItem('初期設定', 'menuSetup')
      .addItem('見本のデータを入れる', 'menuSample')
      .addItem('動作チェック', 'menuSelfCheck'))
    .addToUi();
}

function menuNextWeek() { run_('次の週の表を作る', function (ss, st) { return makeWeek_(ss, st, defaultWeekStart_(ss)); }); }
function menuAutoAssign() {
  run_('未割当を自動で割り当てる', function (ss, st) {
    const board = readBoard_(activeWeek_(ss), st);
    const ctx = context_(ss, st, board.start);
    const r = autoAssign_(board, st, ctx);
    if (r.moved) commit_(ss, board, st, '未割当を自動で割り当てる');
    return { log: '割り当て' + r.moved + '件・残り' + r.left + '件' };
  });
}
function menuTidy() {
  run_('整える', function (ss, st) {
    const board = readBoard_(activeWeek_(ss), st);
    commit_(ss, board, st, '整える', true);
    return { log: '' };
  });
}
function menuSwap() {
  run_('入れ替える', function (ss, st) {
    const board = readBoard_(activeWeek_(ss), st);
    swap_(ss, board);
    commit_(ss, board, st, '入れ替える');
    return { log: '' };
  });
}
function menuToUnassigned() {
  run_('未割当へ', function (ss, st) {
    const board = readBoard_(activeWeek_(ss), st);
    const n = toUnassigned_(selCells_(ss, board), board);
    if (n) commit_(ss, board, st, '未割当へ');
    return { log: n + '件' };
  });
}
function menuToggleOff() {
  run_('休みにする／戻す', function (ss, st) {
    const board = readBoard_(activeWeek_(ss), st);
    const r = toggleOff_(ss, st, board, selCells_(ss, board));
    if (board.leaveOps.length) commit_(ss, board, st, '休みにする／戻す');
    return { log: r.log };
  });
}
function menuFillMissing() {
  run_('月の予定から抜けを入れる', function (ss, st) {
    const board = readBoard_(activeWeek_(ss), st);
    const plan = readPlan_(ss, st);
    const miss = missingOf_(board, plan, st);
    const U = board.blocks[uIdx_(board)];
    miss.forEach(function (p) { U.days[p.date - board.start].push(planText_(p, st)); });
    if (miss.length) commit_(ss, board, st, '月の予定から抜けを入れる');
    return { log: miss.length + '件' };
  });
}
function menuUndo() {
  run_('元に戻す', function (ss, st) {
    const bk = readBackup_(ss);
    if (!bk) throw userError_('戻せる操作がありません。');
    return restore_(ss, st, bk);
  });
}
function menuUpdateMonth() {
  run_('月の予定を更新する', function (ss, st) {
    const today = serialOf_(new Date(), TZ_), a = s2ymd_(today);
    const b = a[1] === 12 ? [a[0] + 1, 1] : [a[0], a[1] + 1];
    const r1 = makeMonth_(ss, st, a[0], a[1]), r2 = makeMonth_(ss, st, b[0], b[1]);
    return { log: '追加' + (r1.added + r2.added) + '件' };
  });
}
function menuSetup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  try { setup_(ss); } catch (e) { showError_(e); }
}
function menuSample() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), ui = SpreadsheetApp.getUi();
  const pats = ss.getSheetByName(SN.pats);
  if (pats && pats.getLastRow() > 1) {
    const r = ui.alert('見本のデータを入れる', '利用者・スタッフ・訪問の決まりなどを見本のデータに置き換えます。', ui.ButtonSet.OK_CANCEL);
    if (r !== ui.Button.OK) return;
  }
  try { setup_(ss); sample_(ss); } catch (e) { showError_(e); }
}
function menuSelfCheck() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const res = selfCheck_(ss);
  SpreadsheetApp.getUi().alert('動作チェック', res.join('\n'), SpreadsheetApp.getUi().ButtonSet.OK);
}

// メニューの操作の入れ物：順番待ち・記録・エラーの知らせ（うまくいったときは何も出さない）
function run_(name, fn) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) { SpreadsheetApp.getUi().alert('ほかの人が操作中です。少し待ってから押してください。'); return; }
  const t0 = Date.now();
  let res = null, err = null;
  try {
    TZ_ = ss.getSpreadsheetTimeZone();
    res = fn(ss, settings_(ss)) || {};
    SpreadsheetApp.flush();
  } catch (e) { err = e; }
  try { log_(ss, name, err ? 'NG ' + (err.userMessage || err.message || err) : (res.log || ''), (Date.now() - t0) / 1000); } catch (e2) { /* 記録できなくても続ける */ }
  lock.releaseLock();
  if (err) showError_(err);
}
function userError_(msg) { const e = new Error(msg); e.userMessage = msg; return e; }
function showError_(e) {
  const ui = SpreadsheetApp.getUi();
  if (e && e.userMessage) { ui.alert(e.userMessage); return; }
  ui.alert('うまくいきませんでした。\n' + (e && e.message ? e.message : e) + '\n\n途中まで変わっていたら「元に戻す」で戻せます。');
}
function log_(ss, op, text, secs) {
  let sh = ss.getSheetByName(SN.log);
  if (!sh) {
    sh = insertSheetQuiet_(ss, SN.log, ss.getSheets().length);
    sh.getRange(1, 1, 1, 4).setValues([['日時', '操作', '内容', '秒']]);
    sh.hideSheet();
  }
  sh.appendRow([new Date(), op, String(text).replace(/^=/, '＝'), Math.round(secs * 10) / 10]);
}
// シートを足すと開いているシートが移るので、元へ戻す
function insertSheetQuiet_(ss, name, idx) {
  const act = ss.getActiveSheet();
  const sh = ss.insertSheet(name, idx);
  if (act) act.activate();
  return sh;
}

// ===================== 文字・時刻・日付 =====================
function nt_(v) {
  return String(v == null ? '' : v)
    .replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .replace(/　/g, ' ').replace(/\s+/g, ' ').trim();
}
function nameKey_(v) { return nt_(v).replace(/\s/g, ''); }
function splitList_(s) { return nt_(s).split(/[,、|・\/\s]+/).map(function (x) { return x.trim(); }).filter(function (x) { return x; }); }
function toNum_(x) { const t = nt_(x); if (t === '') return NaN; const n = Number(t); return isFinite(n) ? n : NaN; }
function colL_(c) { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; }
function parseClock_(v) {
  let t = nt_(v).replace(/\s/g, '');
  if (!t) return null;
  const pm = /PM|午後/i.test(t), am = /AM|午前/i.test(t);
  t = t.replace(/PM|AM|午後|午前/ig, '');
  let m, h, mi;
  if ((m = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/))) { h = +m[1]; mi = +m[2]; }
  else if ((m = t.match(/^(\d{1,2})時半$/))) { h = +m[1]; mi = 30; }
  else if ((m = t.match(/^(\d{1,2})時(?:(\d{1,2})分?)?$/))) { h = +m[1]; mi = m[2] ? +m[2] : 0; }
  else if ((m = t.match(/^(\d{1,2})(\d{2})$/))) { h = +m[1]; mi = +m[2]; }
  else if ((m = t.match(/^(\d{1,2})$/))) { h = +m[1]; mi = 0; }
  else return null;
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (h > 24 || mi > 59 || (h === 24 && mi > 0)) return null;
  return h * 60 + mi;
}
function hoursSpan_(v) { // 勤務時間「9:00-18:00」。終わりが無ければ 24:00 まで
  const t = nt_(v).replace(/\s/g, '').replace(/[〜~ー−‐–—―]/g, '-');
  const p = t.split('-').filter(function (x) { return x !== ''; });
  if (!p.length || !/^\d{1,2}:\d{2}$/.test(p[0])) return null;
  const s = parseClock_(p[0]);
  if (s == null) return null;
  const e = p.length > 1 ? parseClock_(p[1]) : null;
  return { s: s, e: e == null || e <= s ? 1440 : e };
}
function hasTime_(v) { return /\d{1,2}[:：]\d{2}/.test(String(v)); }
function fmtClock_(m) { return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); }
function ymd2s_(y, m, d) { return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000); }
function s2ymd_(n) { const dt = new Date(Date.UTC(1899, 11, 30) + n * 86400000); return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]; }
function wd_(n) { return ((n - 1) % 7 + 7) % 7; } // 0=日曜
function daysInMonth_(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
function fmtMD_(n) { const a = s2ymd_(n); return a[1] + '/' + a[2] + '(' + DAYJ.charAt(wd_(n)) + ')'; }
function fmtYM_(y, m) { return y + '/' + ('0' + m).slice(-2); }
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function serialOf_(v, tz) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.floor(v) : null;
  if (isDate_(v)) {
    if (isNaN(v.getTime())) return null;
    const p = Utilities.formatDate(v, tz || TZ_, 'yyyy-M-d').split('-');
    return ymd2s_(+p[0], +p[1], +p[2]);
  }
  return parseDateText_(String(v), null);
}
function parseDateText_(text, near) {
  const t = nt_(text).replace(/\s/g, '').replace(/\(.*?\)/g, '').replace(/[年月]/g, '/').replace(/日/g, '').replace(/[.\-]/g, '/');
  let m;
  if ((m = t.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/))) return validYmd_(+m[1], +m[2], +m[3]);
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})$/))) {
    const base = near == null ? new Date().getFullYear() : s2ymd_(near)[0];
    let best = null;
    [base - 1, base, base + 1].forEach(function (y) {
      const s = validYmd_(y, +m[1], +m[2]);
      const ref = near == null ? ymd2s_(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()) : near;
      if (s != null && (best == null || Math.abs(s - ref) < Math.abs(best - ref))) best = s;
    });
    return best;
  }
  return null;
}
function validYmd_(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth_(y, m)) return null;
  return ymd2s_(y, m, d);
}

// ===================== 表を読む =====================
function sheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh) throw userError_('「' + name + '」のシートがありません。「管理」→「初期設定」を押してください。');
  return sh;
}
function table_(sh) {
  const lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 1 || lc < 1) return { hdr: [], rows: [], disp: [], idx: {} };
  const rg = sh.getRange(1, 1, lr, lc);
  const v = rg.getValues(), dv = rg.getDisplayValues();
  const hdr = dv[0].map(function (x) { return nt_(x); });
  const idx = {};
  hdr.forEach(function (h, i) { if (h && !(h in idx)) idx[h] = i; });
  return { hdr: hdr, rows: v.slice(1), disp: dv.slice(1), idx: idx };
}
function col_(t, name) { const i = t.idx[nt_(name)]; return i == null ? -1 : i; }
function need_(t, names, sheetName) {
  names.forEach(function (n) { if (col_(t, n) < 0) throw userError_('「' + sheetName + '」の1行目に「' + n + '」の列がありません。'); });
}
function cell_(t, i, name) { const c = col_(t, name); return c < 0 ? '' : t.disp[i][c]; }
function raw_(t, i, name) { const c = col_(t, name); return c < 0 ? '' : t.rows[i][c]; }

function settings_(ss) {
  const m = {};
  const sh = ss.getSheetByName(SN.conf);
  if (sh && sh.getLastRow() >= 1) {
    sh.getRange(1, 1, sh.getLastRow(), 2).getDisplayValues().forEach(function (r) { const k = nt_(r[0]); if (k) m[k] = nt_(r[1]); });
  }
  const get = function (k) { return m[k] == null || m[k] === '' ? null : m[k]; };
  const num = function (k, d) { const x = toNum_(get(k)); return isNaN(x) ? d : x; };
  const hoursText = get('ふだんの勤務時間') || '9:00-18:00';
  const pm = parseClock_(get('午後の始まり') || '13:00');
  const ch = readChoices_(ss);
  return {
    defHoursText: hoursText, defHours: hoursSpan_(hoursText) || { s: 540, e: 1080 },
    pmStart: pm == null ? 780 : pm, amSlots: num('午前の上限（自動割当）', 3), pmSlots: num('午後の上限（自動割当）', 4),
    spare: Math.max(0, Math.min(5, num('空けておく行の数', 1))),
    minGap: num('最低の空き（分）', 15), sameArea: num('同じエリアの移動（分）', 10), diffArea: num('違うエリアの移動（分）', 20),
    travel: num('移動の余裕（分）', 30), defDur: num('時間が無いときの所要分', 60),
    nonVisit: splitList_(get('訪問でない予定のラベル') || ''),
    useHistory: !/しない|いいえ|no|false|×/i.test(get('前の週と同じ看護師に入れる') || 'する'),
    historyWeeks: num('さかのぼる週の数', 5),
    ins: ch.ins, insList: ch.insList, labels: ch.labels
  };
}
function readChoices_(ss) {
  const out = { labels: [], ins: {}, insList: [] };
  const addIns = function (code, type, dur) {
    code = nt_(code);
    if (!code || out.ins[code]) return;
    const n = toNum_(dur);
    out.ins[code] = { type: nt_(type), dur: isNaN(n) || n <= 0 ? null : n };
    out.insList.push(code);
  };
  const sh = ss.getSheetByName(SN.choice);
  if (sh && sh.getLastRow() >= 2) {
    const t = table_(sh);
    t.disp.forEach(function (r, i) {
      const lb = nt_(cell_(t, i, 'ラベル'));
      if (lb && out.labels.indexOf(lb) < 0) out.labels.push(lb);
      addIns(cell_(t, i, '保険'), cell_(t, i, '種類'), cell_(t, i, '所要分'));
    });
  }
  if (!out.labels.length) out.labels = DEFAULT_CHOICES.labels.slice();
  if (!out.insList.length) DEFAULT_CHOICES.ins.forEach(function (x) { addIns(x[0], x[1], x[2]); });
  return out;
}
function durOf_(code, st) { const x = st.ins[nt_(code)]; return x && x.dur ? x.dur : st.defDur; }
// 「介」「医療保険」などを選択肢の書き方（介3・医療など）にそろえる
function insCode_(v, dur, st) {
  const t = nt_(v).replace(/\s/g, '');
  if (!t) return '';
  if (st.ins[t]) return t;
  let type = '';
  if (/^(予|介護予防|要支援)/.test(t)) type = '予';
  else if (/^介/.test(t)) type = '介';
  else if (/^医/.test(t)) type = '医';
  else if (/^精/.test(t)) type = '精';
  if (!type) return t;
  const c = st.insList.filter(function (k) { return st.ins[k].type === type; })
    .sort(function (a, b) { return (st.ins[a].dur || 0) - (st.ins[b].dur || 0); });
  if (!c.length) return t;
  const want = dur || st.defDur;
  for (let i = 0; i < c.length; i++) if ((st.ins[c[i]].dur || st.defDur) >= want) return c[i];
  return c[c.length - 1];
}
function isInsToken_(tok, st) {
  if (st.ins[tok]) return true;
  return /^(介|医|予|精|介護|医療保険|介護保険|介護予防)$/.test(tok);
}

function readStaff_(ss) {
  const t = table_(sheet_(ss, SN.staff));
  need_(t, ['氏名', '日', '月', '火', '水', '木', '金', '土'], SN.staff);
  const out = [];
  t.rows.forEach(function (r, i) {
    const name = nt_(cell_(t, i, '氏名'));
    if (!name) return;
    const hours = [];
    for (let w = 0; w < 7; w++) hours.push(nt_(cell_(t, i, DAYJ.charAt(w))));
    const ord = toNum_(cell_(t, i, '表示順'));
    out.push({ row: i + 2, name: name, key: nameKey_(name), order: isNaN(ord) ? 1000 + i : ord, hours: hours,
      start: serialOf_(raw_(t, i, '開始日')), end: serialOf_(raw_(t, i, '終了日')) });
  });
  out.sort(function (a, b) { return a.order - b.order || a.row - b.row; });
  return out;
}
function readPatients_(ss) {
  const t = table_(sheet_(ss, SN.pats));
  need_(t, ['利用者名'], SN.pats);
  const map = {};
  t.rows.forEach(function (r, i) {
    const name = nt_(cell_(t, i, '利用者名'));
    if (!name) return;
    const k = nameKey_(name);
    if (map[k]) return;
    map[k] = {
      name: name, ins: cell_(t, i, '保険'), area: nt_(cell_(t, i, 'エリア')),
      pref: splitList_(cell_(t, i, '担当希望')).map(nameKey_), ng: splitList_(cell_(t, i, '入れない人')).map(nameKey_),
      start: serialOf_(raw_(t, i, '開始日')), end: serialOf_(raw_(t, i, '終了日'))
    };
  });
  return map;
}
function readLeave_(ss) {
  const sh = ss.getSheetByName(SN.leave);
  const map = {};
  if (!sh) return map;
  const t = table_(sh);
  if (col_(t, '日付') < 0 || col_(t, '看護師') < 0) return map;
  t.rows.forEach(function (r, i) {
    const s = serialOf_(raw_(t, i, '日付')), nk = nameKey_(cell_(t, i, '看護師'));
    if (s == null || !nk) return;
    const k = s + '|' + nk;
    if (!(k in map)) map[k] = { v: nt_(cell_(t, i, '休/出')), row: i + 2 };
  });
  return map;
}
function readTravel_(ss) {
  const sh = ss.getSheetByName(SN.travel);
  const map = {};
  if (!sh || sh.getLastRow() < 2) return map;
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) {
    const a = nt_(r[0]), b = nt_(r[1]), n = toNum_(r[2]);
    if (!a || !b || isNaN(n)) return;
    map[a + '|' + b] = n; map[b + '|' + a] = n;
  });
  return map;
}
function travelNeed_(a, b, st, tr) {
  if (!a || !b) return st.minGap;
  if (a === b) return st.sameArea;
  const n = tr[a + '|' + b];
  return n == null ? st.diffArea : n;
}

// ===================== 1件の書き方 =====================
// 1件＝1セル。「9:00 介3 山田花子 月1 ／メモ」。並びは自由に打ってよく、「整える」でこの並びにそろう
function parseItem_(text, st) {
  let t = String(text == null ? '' : text).replace(/[\r\n]+/g, ' ');
  let memo = '';
  const mi = t.search(/[／\/]/);
  if (mi >= 0) { memo = t.slice(mi + 1).trim(); t = t.slice(0, mi); }
  t = nt_(t);
  const out = { s: null, ins: '', labels: [], name: '', memo: memo, empty: !t && !memo };
  const name = [];
  t.split(' ').filter(function (x) { return x; }).forEach(function (tok) {
    let m;
    if (out.s == null && (m = tok.match(/^(\d{1,2}:\d{2}|\d{1,2}時(?:半|\d{1,2}分?)?)(?:[-~〜ー−].*)?$/))) {
      const s = parseClock_(m[1]);
      if (s != null) { out.s = s; return; }
    }
    if (!out.ins && isInsToken_(tok, st)) { out.ins = insCode_(tok, null, st); return; }
    if (st.labels.indexOf(tok) >= 0 || st.nonVisit.indexOf(tok) >= 0) { if (out.labels.indexOf(tok) < 0) out.labels.push(tok); return; }
    name.push(tok);
  });
  out.name = name.join(' ');
  out.key = nameKey_(out.name);
  out.cancelled = out.labels.indexOf('休') >= 0;
  out.accompany = out.ins === '同行' || out.labels.indexOf('同行') >= 0;
  out.nonVisit = out.labels.concat([out.ins]).some(function (x) { return x && st.nonVisit.indexOf(x) >= 0; });
  out.e = out.s == null ? null : out.s + durOf_(out.ins, st);
  return out;
}
function fmtItem_(it) {
  const a = [];
  if (it.s != null) a.push(fmtClock_(it.s));
  if (it.ins) a.push(it.ins);
  if (it.name) a.push(it.name);
  it.labels.forEach(function (x) { a.push(x); });
  let s = a.join(' ');
  if (it.memo) s += (s ? ' ' : '') + '／' + it.memo;
  return s;
}
function tidyText_(text, st) { const it = parseItem_(text, st); return it.empty ? '' : fmtItem_(it); }
function planText_(p, st) {
  const it = { s: p.s, ins: p.ins, name: p.name, labels: p.label ? [p.label] : [], memo: p.memo };
  return fmtItem_(it);
}

// ===================== 訪問の決まり・月の予定 =====================
function readRules_(ss, noWrite) {
  const sh = sheet_(ss, SN.rules), t = table_(sh);
  need_(t, ['利用者名', '頻度', '曜日', '時刻'], SN.rules);
  const rules = [], seen = {}, fix = [];
  let maxId = 0;
  t.disp.forEach(function (d, i) { const m = nt_(cell_(t, i, '決まりID')).match(/^K(\d+)$/); if (m) maxId = Math.max(maxId, +m[1]); });
  t.rows.forEach(function (r, i) {
    const name = nt_(cell_(t, i, '利用者名'));
    if (!name) return;
    let id = nt_(cell_(t, i, '決まりID'));
    if (!id || seen[id]) { maxId++; id = 'K' + ('000' + maxId).slice(-4); fix.push({ i: i, id: id }); }
    seen[id] = 1;
    const stop = raw_(t, i, '休止');
    rules.push({
      row: i + 2, name: name, id: id, freq: cell_(t, i, '頻度'), wds: cell_(t, i, '曜日'), nth: cell_(t, i, '第何週'),
      fixedRaw: raw_(t, i, '固定日'), fixedDisp: cell_(t, i, '固定日'), baseRaw: raw_(t, i, '基準月'), baseDisp: cell_(t, i, '基準月'),
      time: cell_(t, i, '時刻'), dur: cell_(t, i, '所要分'), ins: cell_(t, i, '保険'), label: cell_(t, i, 'ラベル'),
      memo: cell_(t, i, 'メモ'), stop: stop === true || /^(TRUE|休止|○|はい|yes)$/i.test(nt_(stop))
    });
  });
  if (fix.length && !noWrite && col_(t, '決まりID') >= 0) {
    const c = col_(t, '決まりID');
    const vals = t.disp.map(function (d) { return [d[c]]; });
    fix.forEach(function (f) { vals[f.i][0] = f.id; });
    sh.getRange(2, c + 1, vals.length, 1).setValues(vals);
  }
  return rules;
}
function readPlan_(ss, st) {
  const t = table_(sheet_(ss, SN.plan));
  need_(t, HEADERS.plan, SN.plan);
  const out = [];
  t.rows.forEach(function (r, i) {
    const name = nt_(cell_(t, i, '利用者名'));
    if (!name) return;
    const s = parseClock_(String(cell_(t, i, '時間')).split(/[-~〜]/)[0]);
    const ins = insCode_(cell_(t, i, '保険'), null, st);
    out.push({ row: i + 2, month: nt_(cell_(t, i, '月')), date: serialOf_(raw_(t, i, '日付')), name: name,
      label: nt_(cell_(t, i, 'ラベル')), ins: ins, s: s, memo: String(cell_(t, i, 'メモ')).trim(), key: nt_(cell_(t, i, '元')) });
  });
  return out;
}
function freqOf_(f) {
  const t = nt_(f).replace(/\s/g, '').replace(/[ケかカ箇]月/g, 'ヶ月');
  let m;
  if (t === '') return { kind: 'W', label: '', blank: true };
  if (t === '毎週') return { kind: 'W', label: '' };
  if ((m = t.match(/^隔週(\d(?:[\/・,、]\d)*)$/))) return { kind: 'B', nth: m[1].split(/[\/・,、]/).map(Number), label: '隔週' };
  if (t === '隔週') return { kind: 'B', nth: [1, 3, 5], label: '隔週' };
  if (t === '月1' || t === '月一') return { kind: 'M', count: 1, every: 1, label: '月1' };
  if (t === '月2' || t === '月二') return { kind: 'M', count: 2, every: 1, label: '月2' };
  if ((m = t.match(/^(\d)ヶ月(?:に1回|毎|ごと)?$/))) return { kind: 'M', count: 1, every: +m[1], label: m[1] + 'ヶ月' };
  if (/^(特指|特別)/.test(t)) return { kind: 'S', label: '特指' };
  if (t === '臨時') return { kind: 'T', label: '臨時' };
  return null;
}
function weekdays_(v) {
  const t = nt_(v), out = [];
  for (let i = 0; i < t.length; i++) { const w = DAYJ.indexOf(t.charAt(i)); if (w >= 0 && out.indexOf(w) < 0) out.push(w); }
  return out;
}
function nths_(v) {
  const out = [];
  splitList_(v).forEach(function (x) {
    if (/最終|最後|^L$/i.test(x)) out.push('L');
    else { const m = x.match(/(\d)/); if (m && +m[1] >= 1 && +m[1] <= 5) out.push(+m[1]); }
  });
  return out;
}
function fixedOf_(raw, disp, y, m) {
  const out = { days: [], date: null };
  if (isDate_(raw)) { out.date = serialOf_(raw); return out; }
  if (typeof raw === 'number' && raw > 31) { out.date = Math.floor(raw); return out; }
  nt_(disp).split(/[,、|・\s]+/).filter(function (x) { return x; }).forEach(function (x) {
    const t = x.replace(/日$/, '');
    if (/^\d{1,2}$/.test(t)) { const d = +t; if (d >= 1 && d <= 31) out.days.push(d); return; }
    const s = parseDateText_(t, ymd2s_(y, m, 1));
    if (s != null && out.date == null) out.date = s;
  });
  return out;
}
function baseMonthOf_(raw, disp) {
  if (isDate_(raw)) { const a = s2ymd_(serialOf_(raw)); return { y: a[0], m: a[1] }; }
  if (typeof raw === 'number' && raw > 31) { const a = s2ymd_(Math.floor(raw)); return { y: a[0], m: a[1] }; }
  const t = nt_(disp).replace(/\s/g, '');
  let m;
  if ((m = t.match(/^(\d{4})\D+(\d{1,2})/))) return { y: +m[1], m: +m[2] };
  if ((m = t.match(/^(\d{1,2})月?$/))) return +m[1] >= 1 && +m[1] <= 12 ? { y: null, m: +m[1] } : null;
  return null;
}
function nthWeekday_(first, nDays, w, k) {
  const f = first + ((w - wd_(first)) + 7) % 7;
  if (k === 'L') { let s = f; while (s + 7 <= first + nDays - 1) s += 7; return s; }
  const s = f + 7 * (k - 1);
  return s <= first + nDays - 1 ? s : null;
}
function startOf_(fx, base, y, m) {
  if (fx.date != null) return fx.date;
  if (!fx.days.length) return null;
  if (base) {
    if (base.y) return validYmd_(base.y, base.m, fx.days[0]);
    let best = null;
    const near = ymd2s_(y, m, 1);
    [y - 1, y, y + 1].forEach(function (yy) {
      const s = validYmd_(yy, base.m, fx.days[0]);
      if (s != null && (best == null || Math.abs(s - near) < Math.abs(best - near))) best = s;
    });
    return best;
  }
  return validYmd_(y, m, fx.days[0]);
}
// 1か月分の予定を決まりから作る。読めない決まりは bad に行の番号を入れる（訪問の決まりの行を赤くする）
function generateMonth_(rules, pats, y, m, st) {
  const rows = [], bad = [];
  const first = ymd2s_(y, m, 1), nDays = daysInMonth_(y, m), last = first + nDays - 1, ym = fmtYM_(y, m);
  rules.forEach(function (r) {
    if (r.stop) return;
    const p = pats[nameKey_(r.name)];
    const fq = freqOf_(r.freq);
    const times = splitList_(r.time).map(parseClock_).filter(function (x) { return x != null; });
    if (!fq || !times.length) { bad.push(r.row); return; }
    const durN = toNum_(r.dur), dur = isNaN(durN) || durN <= 0 ? null : durN;
    const ins = insCode_(nt_(r.ins) || (p ? p.ins : ''), dur, st);
    const label = nt_(r.label) || fq.label, memo = String(r.memo || '').trim();
    const wds = weekdays_(r.wds), nths = nths_(r.nth);
    const fx = fixedOf_(r.fixedRaw, r.fixedDisp, y, m), base = baseMonthOf_(r.baseRaw, r.baseDisp);
    let dates = [], undecided = 0;
    if (fq.kind === 'W' || fq.kind === 'B') {
      if (!wds.length) { bad.push(r.row); return; }
      for (let s = first; s <= last; s++) {
        if (wds.indexOf(wd_(s)) < 0) continue;
        if (fq.kind === 'B' && fq.nth.indexOf(Math.floor((s - first) / 7) + 1) < 0) continue;
        dates.push(s);
      }
    } else if (fq.kind === 'M') {
      if (fq.every > 1 && base) {
        const diff = base.y ? (y * 12 + m) - (base.y * 12 + base.m) : (m - base.m);
        if (base.y && diff < 0) return;
        if (((diff % fq.every) + fq.every) % fq.every !== 0) return;
      }
      let decided = true;
      if (fx.days.length) {
        const ds = fx.days.slice();
        if (fq.count === 2 && ds.length === 1) ds.push(ds[0] + 14 <= nDays ? ds[0] + 14 : ds[0] - 14);
        ds.forEach(function (x) { if (x >= 1) dates.push(first + Math.min(x, nDays) - 1); });
      } else if (fx.date != null) {
        if (fx.date >= first && fx.date <= last) dates.push(fx.date);
      } else if (wds.length && nths.length) {
        wds.forEach(function (w) { nths.forEach(function (k) { const s = nthWeekday_(first, nDays, w, k); if (s != null) dates.push(s); }); });
      } else decided = false;
      dates = dates.filter(function (s, i, a) { return a.indexOf(s) === i; }).sort(function (a, b) { return a - b; });
      if (!decided) undecided = fq.count;
      else if (fx.date == null && dates.length < fq.count) undecided = fq.count - dates.length;
    } else {
      const s0 = startOf_(fx, base, y, m);
      if (s0 == null) { bad.push(r.row); return; }
      if (fq.kind === 'S') { for (let s = s0; s < s0 + 14; s++) if (s >= first && s <= last) dates.push(s); }
      else if (s0 >= first && s0 <= last) dates.push(s0);
    }
    if (p) dates = dates.filter(function (s) { return (p.start == null || s >= p.start) && (p.end == null || s <= p.end); });
    if (p && undecided && ((p.start != null && p.start > last) || (p.end != null && p.end < first))) undecided = 0;
    dates.forEach(function (s) {
      times.forEach(function (t) {
        rows.push({ month: ym, date: s, name: r.name, label: label, ins: ins, time: fmtClock_(t), memo: memo, key: r.id + '|' + s + '|' + t });
      });
    });
    for (let k = 0; k < undecided; k++) {
      times.forEach(function (t) {
        rows.push({ month: ym, date: null, name: r.name, label: label, ins: ins, time: fmtClock_(t), memo: memo, key: r.id + '|' + ym + '|U' + (k + 1) + '|' + t });
      });
    }
  });
  return { rows: rows, bad: bad };
}
function makeMonth_(ss, st, y, m) {
  const rules = readRules_(ss);
  const gen = generateMonth_(rules, readPatients_(ss), y, m, st);
  markBadRules_(ss, gen.bad);
  const sh = sheet_(ss, SN.plan);
  const lr = sh.getLastRow(), lc = Math.max(sh.getLastColumn(), HEADERS.plan.length);
  const hdr = sh.getRange(1, 1, 1, lc).getDisplayValues()[0].map(nt_);
  const ix = {};
  hdr.forEach(function (h, i) { if (h && !(h in ix)) ix[h] = i; });
  HEADERS.plan.forEach(function (n) { if (ix[n] == null) throw userError_('「' + SN.plan + '」の1行目に「' + n + '」の列がありません。'); });
  const cur = lr > 1 ? sh.getRange(2, 1, lr - 1, lc).getValues() : [];
  const keys = {};
  cur.forEach(function (r) { const k = String(r[ix['元']]).trim(); if (k) keys[k] = 1; });
  const add = gen.rows.filter(function (r) { return !keys[r.key]; });
  if (add.length) {
    const rowsNew = add.map(function (r) {
      const a = [];
      for (let i = 0; i < lc; i++) a.push('');
      a[ix['月']] = r.month; a[ix['日付']] = r.date == null ? '' : r.date; a[ix['利用者名']] = r.name;
      a[ix['ラベル']] = r.label; a[ix['保険']] = r.ins; a[ix['時間']] = r.time; a[ix['メモ']] = r.memo; a[ix['元']] = r.key;
      return a;
    });
    const all = cur.filter(function (r) { return r.some(function (x) { return x !== '' && x !== null && x !== false; }); }).concat(rowsNew);
    const keyed = all.map(function (r) {
      const ds = serialOf_(r[ix['日付']]);
      let mk;
      if (ds != null) { const a = s2ymd_(ds); mk = fmtYM_(a[0], a[1]); } else mk = nt_(r[ix['月']]).replace(/\/(\d)$/, '/0$1');
      const s = parseClock_(String(r[ix['時間']]).split(/[-~〜]/)[0]);
      return { r: r, mk: mk, ds: ds == null ? 1e9 : ds, ts: s == null ? 9999 : s, nm: nt_(r[ix['利用者名']]) };
    });
    keyed.sort(function (a, b) { return a.mk < b.mk ? -1 : a.mk > b.mk ? 1 : a.ds - b.ds || a.ts - b.ts || (a.nm < b.nm ? -1 : a.nm > b.nm ? 1 : 0); });
    const out = keyed.map(function (k) { return k.r; });
    if (sh.getMaxRows() < out.length + 1) sh.insertRowsAfter(sh.getMaxRows(), out.length + 1 - sh.getMaxRows());
    sh.getRange(2, ix['月'] + 1, out.length, 1).setNumberFormat('@');
    sh.getRange(2, ix['時間'] + 1, out.length, 1).setNumberFormat('@');
    if (lr - 1 > out.length) sh.getRange(out.length + 2, 1, lr - 1 - out.length, lc).clearContent();
    sh.getRange(2, 1, out.length, lc).setValues(out);
    sh.getRange(2, ix['日付'] + 1, out.length, 1).setNumberFormat('m/d(ddd)');
  }
  return { added: add.length, bad: gen.bad.length };
}
// 読めない決まりの行を赤くする（ほかの行の色は消す）
function markBadRules_(ss, bad) {
  const sh = ss.getSheetByName(SN.rules);
  if (!sh || sh.getLastRow() < 2) return;
  const n = sh.getLastRow() - 1, lc = Math.max(sh.getLastColumn(), 1);
  const bg = [];
  for (let i = 0; i < n; i++) { const c = bad.indexOf(i + 2) >= 0 ? C.red : null; const r = []; for (let j = 0; j < lc; j++) r.push(c); bg.push(r); }
  sh.getRange(2, 1, n, lc).setBackgrounds(bg);
}

// ===================== 週の表を作る =====================
function listWeeks_(ss) {
  const out = [];
  ss.getSheets().forEach(function (sh) {
    if (!/^週\s/.test(sh.getName())) return;
    const s = serialOf_(sh.getRange(1, W.D0).getValue());
    if (s != null) out.push({ sh: sh, name: sh.getName(), start: s });
  });
  return out.sort(function (a, b) { return b.start - a.start; });
}
function defaultWeekStart_(ss) {
  const weeks = listWeeks_(ss);
  if (weeks.length) return weeks[0].start + 7;
  const today = serialOf_(new Date(), TZ_);
  return today - wd_(today);
}
function activeWeek_(ss) {
  const sh = ss.getActiveSheet();
  if (/^週\s/.test(sh.getName()) && serialOf_(sh.getRange(1, W.D0).getValue()) != null) return sh;
  throw userError_('週の表を開いてから押してください。');
}
// 看護師のその日の勤務：{off, s, e, text}
function hoursOf_(staff, leave, serial, st) {
  if ((staff.start != null && serial < staff.start) || (staff.end != null && serial > staff.end)) return { off: true, text: '休' };
  const lv = leave[serial + '|' + staff.key];
  const x = lv ? lv.v : '';
  const w = staff.hours[wd_(serial)];
  let txt;
  if (x === '休') txt = '休';
  else if (hasTime_(x)) txt = x;
  else if (hasTime_(w)) txt = w;
  else if (w !== '' || x === '出') txt = st.defHoursText;
  else txt = '休';
  if (txt === '休') return { off: true, text: txt };
  const sp = hoursSpan_(txt) || st.defHours;
  return { off: false, s: sp.s, e: sp.e, text: txt };
}
// 自動割当・休みの切り替えで使う、その週の表の外の情報
function context_(ss, st, start) {
  const staff = readStaff_(ss), leave = readLeave_(ss);
  const hours = {};
  staff.forEach(function (s) { const r = []; for (let d = 0; d < 7; d++) r.push(hoursOf_(s, leave, start + d, st)); hours[s.key] = r; });
  return { staff: staff, leave: leave, hours: hours, pats: readPatients_(ss), travel: readTravel_(ss) };
}
function historyIndex_(st, start, weeks) {
  return weeks.filter(function (w) { return w.start < start; }).slice(0, Math.max(0, st.historyWeeks)).map(function (w) {
    const b = readBoard_(w.sh, st, true), idx = {};
    b.blocks.forEach(function (bl) {
      if (bl.kind !== 'N') return;
      for (let d = 0; d < 7; d++) bl.days[d].forEach(function (text) {
        const it = parseItem_(text, st);
        if (!it.key || it.cancelled) return;
        (idx[it.key + '|' + d] = idx[it.key + '|' + d] || []).push({ nurseKey: bl.key, s: it.s });
      });
    });
    return idx;
  });
}
function findHist_(hist, pk, d, s) {
  for (let w = 0; w < hist.length; w++) {
    const list = hist[w][pk + '|' + d];
    if (!list) continue;
    let best = null, bd = Infinity;
    list.forEach(function (c) {
      if (c.used) return;
      const dist = s == null || c.s == null ? 0 : Math.abs(c.s - s);
      if (dist < bd) { bd = dist; best = c; }
    });
    if (best) { best.used = true; return best; }
  }
  return null;
}
function makeWeek_(ss, st, start) {
  const weeks = listWeeks_(ss);
  if (weeks.some(function (w) { return w.start === start; })) throw userError_('その週の表はもうあります。');
  const a = s2ymd_(start);
  let name = '週 ' + a[1] + '/' + a[2] + '〜';
  if (ss.getSheetByName(name)) name = '週 ' + a[0] + '/' + a[1] + '/' + a[2] + '〜';
  // その週の月の予定が無ければ作る
  let plan = readPlan_(ss, st);
  const have = {};
  plan.forEach(function (p) {
    if (p.date != null) { const x = s2ymd_(p.date); have[fmtYM_(x[0], x[1])] = 1; }
    else if (p.month) have[p.month.replace(/\/(\d)$/, '/0$1')] = 1;
  });
  let made = false;
  for (let d = 0; d < 7; d++) {
    const x = s2ymd_(start + d), k = fmtYM_(x[0], x[1]);
    if (have[k]) continue;
    have[k] = 1; made = true;
    makeMonth_(ss, st, x[0], x[1]);
  }
  if (made) plan = readPlan_(ss, st);
  const inWeek = plan.filter(function (p) { return p.date != null && p.date >= start && p.date <= start + 6; })
    .sort(function (x, y) { return x.date - y.date || (x.s == null ? 9999 : x.s) - (y.s == null ? 9999 : y.s); });
  const ctx = context_(ss, st, start);
  const staff = ctx.staff.filter(function (s) { return (s.start == null || s.start <= start + 6) && (s.end == null || s.end >= start); });
  if (!staff.length) throw userError_('この週に勤務する人が「スタッフ」にいません。');
  const blocks = staff.map(function (s) { return { kind: 'N', name: s.name, key: s.key, days: [[], [], [], [], [], [], []] }; });
  blocks.push({ kind: 'U', name: '未割当', key: U_KEY, days: [[], [], [], [], [], [], []] });
  const board = { start: start, blocks: blocks };
  const hist = st.useHistory ? historyIndex_(st, start, weeks) : [];
  const byKey = {};
  blocks.forEach(function (b, i) { byKey[b.key] = i; });
  inWeek.forEach(function (p) {
    const d = p.date - start, text = planText_(p, st), it = parseItem_(text, st);
    const tryPut = function (nk) {
      const bi = byKey[nk];
      if (bi == null || blocks[bi].kind !== 'N') return false;
      if (whyNot_(board, bi, d, it, st, ctx, true)) return false;
      blocks[bi].days[d].push(text);
      return true;
    };
    if (st.useHistory && it.key) {
      const c = findHist_(hist, it.key, d, it.s);
      if (c && tryPut(c.nurseKey)) return;
    }
    const pt = ctx.pats[it.key];
    if (pt && pt.pref.some(tryPut)) return;
    blocks[blocks.length - 1].days[d].push(text);
  });
  let idx = 0;
  if (weeks.length) idx = Math.min.apply(null, weeks.map(function (w) { return w.sh.getIndex(); })) - 1;
  const sh = ss.insertSheet(name, idx);
  writeWeek_(sh, start, blocks, st);
  sh.activate();
  refreshWeekList_(ss);
  return { log: name + '・予定' + inWeek.length + '件' };
}

// ===================== 週の表の形 =====================
// blocks: [{kind:'N'|'U', name, key, days:[[文字…]×7]}]。中身は時刻順にそろえ、行の数を決めて表全体を書く
function arrange_(b, st) {
  for (let d = 0; d < 7; d++) {
    const list = b.days[d].map(function (t, i) { return { t: tidyText_(t, st), i: i }; }).filter(function (x) { return x.t; });
    list.forEach(function (x) { x.s = parseItem_(x.t, st).s; });
    list.sort(function (x, y) { return (x.s == null ? 1e6 : x.s) - (y.s == null ? 1e6 : y.s) || x.i - y.i; });
    b.days[d] = list.map(function (x) { return x.t; });
  }
}
function layout_(blocks, st) {
  let r = W.FIRST;
  return blocks.map(function (b, i) {
    const most = Math.max.apply(null, b.days.map(function (x) { return x.length; }));
    const n = Math.max(most + st.spare, 1);
    const L = { band: r, first: r + 1, n: n, idx: i };
    r += 1 + n;
    return L;
  }).concat([{ end: r - 1 }]);
}
function writeWeek_(sh, start, blocks, st) {
  blocks.forEach(function (b) { arrange_(b, st); });
  const lays = layout_(blocks, st), END = lays.pop().end;
  const F = weekFormulas_(END, st);
  // 大きさ
  const needRows = END + W.EXTRA_ROWS;
  if (sh.getMaxRows() < needRows) sh.insertRowsAfter(sh.getMaxRows(), needRows - sh.getMaxRows());
  if (sh.getMaxRows() > needRows + 20) sh.deleteRows(needRows + 1, sh.getMaxRows() - needRows);
  if (sh.getMaxColumns() < W.NCOL) sh.insertColumnsAfter(sh.getMaxColumns(), W.NCOL - sh.getMaxColumns());
  if (sh.getMaxColumns() > W.NCOL) sh.deleteColumns(W.NCOL + 1, sh.getMaxColumns() - W.NCOL);
  // 消す
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { if (p.getDescription() === PROTECT_TAG) p.remove(); });
  sh.clearConditionalFormatRules();
  const all = sh.getRange(1, 1, sh.getMaxRows(), W.NCOL);
  all.breakApart();
  sh.clear();
  // 中身（A〜M）
  const v = [];
  for (let r = 1; r <= END; r++) { const row = []; for (let c = 1; c <= W.NK; c++) row.push(''); v.push(row); }
  v[0][W.D0 - 1] = start;
  for (let d = 1; d < 7; d++) v[0][W.D0 - 1 + d] = '=' + colL_(W.D0) + '1+' + d;
  for (let d = 0; d < 7; d++) v[1][W.D0 - 1 + d] = F.dayCount(d);
  blocks.forEach(function (b, i) {
    const L = lays[i];
    const band = v[L.band - 1];
    band[0] = b.kind === 'U' ? '未割当' : b.name;
    band[W.BLK - 1] = i + 1; band[W.TYP - 1] = 'B'; band[W.NK - 1] = b.key;
    for (let d = 0; d < 7; d++) band[W.D0 - 1 + d] = F.band(L, d);
    for (let k = 0; k < L.n; k++) {
      const row = v[L.first - 1 + k];
      row[W.BLK - 1] = i + 1; row[W.TYP - 1] = 'V'; row[W.NK - 1] = b.key;
      for (let d = 0; d < 7; d++) row[W.D0 - 1 + d] = b.days[d][k] || '';
    }
  });
  v[W.FIRST - 1][W.WHY - 1] = F.why;
  sh.getRange(1, 1, END, W.NK).setNumberFormat('@');
  sh.getRange(1, W.D0, 1, 7).setNumberFormat('m/d(ddd)');
  sh.getRange(2, W.D0, 1, 7).setNumberFormat('General');
  sh.getRange(1, W.BLK, END, 1).setNumberFormat('0');
  sh.getRange(1, W.WHY, END, 1).setNumberFormat('General');
  blocks.forEach(function (b, i) { sh.getRange(lays[i].band, W.D0, 1, 7).setNumberFormat('General'); });
  sh.getRange(1, 1, END, W.NK).setValues(v);
  // 計算の列（1・2行目は日ごとの件数、3行目に列ごとの式）
  const h = [[], [], []];
  for (let t = 0; t < W.NT; t++) for (let d = 0; d < 7; d++) {
    h[0].push(t === HT.W ? F.cntVisit(d) : '');
    h[1].push(t === HT.W ? F.cntUn(d) : '');
    h[2].push(F.helper(t, d));
  }
  sh.getRange(1, W.H0, 3, W.NT * 7).setValues(h);
  formatWeek_(sh, blocks, lays, END, st);
}
function formatWeek_(sh, blocks, lays, END, st) {
  const D0 = W.D0;
  // 幅・高さ
  sh.setColumnWidth(1, SIZE.name);
  sh.setColumnWidths(D0, 7, SIZE.day);
  sh.setColumnWidth(W.SP, SIZE.sp);
  sh.setColumnWidth(W.WHY, SIZE.why);
  sh.setColumnWidths(W.BLK, W.NCOL - W.BLK + 1, SIZE.helper);
  sh.setRowHeight(1, SIZE.headH);
  sh.setRowHeight(2, SIZE.countH);
  sh.setRowHeights(W.FIRST, END - W.FIRST + 1, SIZE.rowH);
  // 全体
  sh.getRange(1, 1, END, W.WHY).setFontSize(10).setFontColor('#202124').setVerticalAlignment('middle')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  // 見出し（日付・件数）
  sh.getRange(1, 1, 1, 8).setBackground(C.head).setFontColor(C.headText).setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(1, D0).setFontColor(C.sun);
  sh.getRange(1, D0 + 6).setFontColor(C.sat);
  sh.getRange(2, 1, 1, 8).setBackground(C.countBg).setFontColor(C.sub).setFontSize(9).setHorizontalAlignment('center');
  // 段
  blocks.forEach(function (b, i) {
    const L = lays[i];
    const nameRg = sh.getRange(L.band, 1, 1 + L.n, 1);
    nameRg.merge().setVerticalText(true).setHorizontalAlignment('center').setVerticalAlignment('middle').setFontWeight('bold')
      .setBackground(b.kind === 'U' ? C.uBg : C.nameBg).setFontColor(b.kind === 'U' ? C.uText : C.headText);
    sh.setRowHeight(L.band, SIZE.bandH);
    sh.getRange(L.band, 1, 1, 8).setBorder(true, null, null, null, null, null, C.rule, SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    sh.getRange(L.band, D0, 1, 7).setFontSize(9);
  });
  // 印の理由
  sh.getRange(W.FIRST, W.WHY, END - W.FIRST + 1, 1).setFontSize(9).setFontColor(C.why);
  // 条件付き書式
  sh.setConditionalFormatRules(weekRules_(sh, END, st));
  // 固定・隠す・保護
  sh.setFrozenRows(2);
  sh.setFrozenColumns(1);
  sh.setHiddenGridlines(false);
  sh.hideColumns(W.BLK, W.NCOL - W.BLK + 1);
  const prot = function (rg) { const p = rg.protect().setDescription(PROTECT_TAG); p.setWarningOnly(true); };
  prot(sh.getRange(1, 1, 2, W.NCOL));
  prot(sh.getRange(W.FIRST, 1, END - W.FIRST + 1, 1));
  prot(sh.getRange(W.FIRST, W.WHY, END - W.FIRST + 1, W.NCOL - W.WHY + 1));
  blocks.forEach(function (b, i) { prot(sh.getRange(lays[i].band, D0, 1, 7)); });
}

// 週の表の数式。END=表の最後の行
function weekFormulas_(END, st) {
  // 範囲は表の1行下（だれも動かさない空の行）まで取る。端の行の予定を切り取って動かすと、範囲が縮んでしまうため
  const r1 = W.FIRST, rN = END + 1;
  const L = colL_;
  const R = function (c, a, b) { return L(c) + (a || r1) + ':' + L(c) + (b || rN); };
  const P = function (c) { return R(c, r1 - 1, rN - 1); }; // 1行上へずらした範囲
  const AB = function (c) { return '$' + L(c) + '$' + r1 + ':$' + L(c) + '$' + rN; };
  const Q = "'" + SN.ref + "'!";
  const ref = function (c, a, b) { return Q + '$' + c + '$' + a + ':$' + c + '$' + b; };
  const RF = {
    pKey: ref('A', 2, 800), pArea: ref('B', 2, 800), pNg: ref('C', 2, 800),
    sKey: ref('G', 2, 80), sHrs: ref('H', 2, 80).replace(/\$H\$80$/, '$N$80'),
    lKey: ref('P', 2, 1000), lVal: ref('Q', 2, 1000), tKey: ref('S', 2, 1200), tMin: ref('T', 2, 1200),
    iCode: ref('V', 2, 60), iDur: ref('W', 2, 60),
    defHours: Q + '$Y$2', minGap: Q + '$Y$3', same: Q + '$Y$4', diff: Q + '$Y$5', defDur: Q + '$Y$6',
    insAlt: Q + '$Y$7', labAlt: Q + '$Y$8', nvAlt: Q + '$Y$9'
  };
  const BLK = '$' + R(W.BLK).replace(':', ':$'), TYP = '$' + R(W.TYP).replace(':', ':$'), NK = '$' + R(W.NK).replace(':', ':$');
  const SP = '"[\\s　]"';
  const tok = function (alt) { return '"[\\s　](" & ' + alt + ' & ")[\\s　]"'; };
  const sp = function (x) { return '" "&' + x + '&" "'; };
  const helper = function (t, d) {
    const c = R(W.D0 + d), w = R(hc_(HT.W, d)), s = R(hc_(HT.S, d)), e = R(hc_(HT.E, d)), k = R(hc_(HT.K, d)), a = R(hc_(HT.A, d)), f = R(hc_(HT.F, d));
    if (t === HT.W) {
      return '=ARRAYFORMULA(IF((' + NK + '="")+(' + NK + '="' + U_KEY + '"),"",LET(' +
        'leavev,IFERROR(VLOOKUP(($B$1+' + d + ')&"|"&' + NK + ',{' + RF.lKey + ',' + RF.lVal + '},2,FALSE),""),' +
        'staffv,IFERROR(VLOOKUP(' + NK + ',{' + RF.sKey + ',' + RF.sHrs + '},' + (d + 2) + ',FALSE)&"",""),' +
        'IF(leavev="休","休",IF(REGEXMATCH(leavev,"\\d{1,2}:\\d{2}"),leavev,IF(REGEXMATCH(staffv,"\\d{1,2}:\\d{2}"),staffv,IF((staffv<>"")+(leavev="出"),' + RF.defHours + ',"休")))))))';
    }
    if (t === HT.S) {
      return '=ARRAYFORMULA(IF((' + TYP + '<>"V")+(' + c + '="")+REGEXMATCH(' + c + '&"","^[／/]")+REGEXMATCH(' + sp(c) + ',"[\\s　]休[\\s　]"),"",' +
        'IFERROR(VALUE(REGEXEXTRACT(' + c + '&"","(\\d{1,2})[:：]\\d{2}"))*60+VALUE(REGEXEXTRACT(' + c + '&"","\\d{1,2}[:：](\\d{2})")),"?")))';
    }
    if (t === HT.E) {
      return '=ARRAYFORMULA(IF(ISNUMBER(' + s + '),' + s + '+IFERROR(VLOOKUP(REGEXEXTRACT(' + sp(c) + ',' + tok(RF.insAlt) + '),{' +
        RF.iCode + ',' + RF.iDur + '},2,FALSE),' + RF.defDur + '),""))';
    }
    if (t === HT.K) {
      const T = tok(RF.insAlt + '&"|"&' + RF.labAlt);
      let base = 'REGEXREPLACE(' + sp('REGEXREPLACE(REGEXREPLACE(' + c + '&"","[／/].*$",""),"\\d{1,2}[:：]\\d{2}([\\s　]*[-~〜ー－][\\s　]*\\d{1,2}[:：]\\d{2})?"," ")') + ',' + T + '," ")';
      base = 'REGEXREPLACE(' + base + ',' + T + '," ")';
      base = 'REGEXREPLACE(' + base + ',' + T + '," ")';
      base = 'REGEXREPLACE(' + base + ',' + SP + ',"")';
      return '=ARRAYFORMULA(IF((' + s + '="")+REGEXMATCH(' + sp(c) + ',' + tok(RF.nvAlt) + '),"",' + base +
        '&IF(REGEXMATCH(' + sp(c) + ',"[\\s　]同行[\\s　]"),"#同","")))';
    }
    if (t === HT.A) {
      return '=ARRAYFORMULA(IF(' + k + '="","",IFERROR(VLOOKUP(REGEXREPLACE(' + k + ',"#同$",""),{' + RF.pKey + ',' + RF.pArea + '},2,FALSE),"#無")))';
    }
    // 印：Z=時刻が読めない R=看護師の時間の重なり P=同じ利用者が同じ時間 O=休みの日 H=勤務時間の外 T=移動が間に合わない N=入れない人 X=利用者の表に無い名前
    const ps = P(hc_(HT.S, d)), pe = P(hc_(HT.E, d)), pa = P(hc_(HT.A, d)), pb = '$' + P(W.BLK).replace(':', ':$'), pt = '$' + P(W.TYP).replace(':', ':$');
    return '=ARRAYFORMULA(IF((' + TYP + '<>"V")+(' + s + '=""),"",LET(' +
      'isnurse,(' + NK + '<>"' + U_KEY + '"),hasnum,ISNUMBER(' + s + '),stv,IF(hasnum,' + s + ',0),env,IF(ISNUMBER(' + e + '),' + e + ',0),' +
      'pkey,' + k + ',area,' + a + ',wtxt,REGEXREPLACE(' + w + '&"","[〜~ー－]","-"),' +
      'wst,IFERROR(VALUE(REGEXEXTRACT(wtxt,"^(\\d{1,2}):"))*60+VALUE(REGEXEXTRACT(wtxt,"^\\d{1,2}:(\\d{2})")),0),' +
      'wen,IFERROR(VALUE(REGEXEXTRACT(wtxt,"-\\s*(\\d{1,2}):"))*60+VALUE(REGEXEXTRACT(wtxt,"-\\s*\\d{1,2}:(\\d{2})")),1440),' +
      'prevnum,ISNUMBER(' + ps + '),prevs,IF(prevnum,' + ps + ',0),preve,IF(ISNUMBER(' + pe + '),' + pe + ',0),preva,' + pa + '&"",' +
      'needmin,IF((preva="")+(area="")+(preva="#無")+(area="#無"),' + RF.minGap + ',IF(preva=area,' + RF.same + ',IFERROR(VLOOKUP(preva&"|"&area,{' + RF.tKey + ',' + RF.tMin + '},2,FALSE),' + RF.diff + '))),' +
      'nglist,IFERROR(VLOOKUP(REGEXREPLACE(pkey,"#同$",""),{' + RF.pKey + ',' + RF.pNg + '},2,FALSE)&"",""),' +
      'IF(hasnum,"","Z")' +
      '&IF(isnurse*hasnum*(COUNTIFS(' + BLK + ',' + BLK + ',' + s + ',"<"&env,' + e + ',">"&stv)>1),"R","")' +
      '&IF(hasnum*(pkey<>"")*(RIGHT(pkey,2)<>"#同")*(COUNTIFS(' + k + ',pkey,' + s + ',"<"&env,' + e + ',">"&stv)>1),"P","")' +
      '&IF(isnurse*(' + w + '="休"),"O","")' +
      '&IF(isnurse*hasnum*(' + w + '<>"休")*(' + w + '<>"")*((stv<wst)+(env>wen)),"H","")' +
      '&IF(isnurse*hasnum*(' + pt + '="V")*(' + pb + '=' + BLK + ')*prevnum*(prevs<=stv)*((stv-preve)<needmin),"T","")' +
      '&IF(isnurse*(pkey<>"")*REGEXMATCH(nglist,","&' + NK + '&","),"N","")' +
      '&IF((pkey<>"")*(area="#無"),"X","")' +
      ')))';
  };
  // 段の一番上の行：休み・ふだんと違う勤務時間・件数
  // 件数は段の予定の行を直接数える（計算の列を使うと、計算の列がこのセルも読むので循環参照になる）。
  // 範囲は「次の段の行番号」から文字で組み立てる（セルで指すと、予定を切り取って動かしたときに範囲が縮む）
  const band = function (lay, d) {
    const r = lay.band, w = L(hc_(HT.W, d)) + r;
    const rg = 'INDIRECT("R"&(ROW()+1)&"C:R"&(ROW($' + L(W.BLK) + '$' + (lay.first + lay.n) + ')-1)&"C",FALSE)';
    const n = 'SUMPRODUCT(REGEXMATCH(itemrange&"","^[^／/]")*NOT(REGEXMATCH(" "&itemrange&" ","[\\s　](休|"&' + RF.nvAlt + '&")[\\s　]")))';
    const cnt = 'IF(itemcount>0,itemcount&"件","")';
    return '=LET(itemrange,' + rg + ',itemcount,' + n + ',IF($' + L(W.NK) + r + '="' + U_KEY + '",' + cnt + ',IF(' + w + '="休","休",IF(' + w + '=' + RF.defHours +
      ',' + cnt + ',' + w + '&IF(itemcount>0,"　"&itemcount&"件","")))))';
  };
  const cntVisit = function (d) {
    return '=COUNTIFS(' + AB(W.TYP) + ',"V",' + AB(W.NK) + ',"<>' + U_KEY + '",' + AB(hc_(HT.K, d)) + ',"?*")';
  };
  const cntUn = function (d) {
    return '=COUNTIFS(' + AB(W.NK) + ',"' + U_KEY + '",' + AB(W.TYP) + ',"V",' + AB(W.D0 + d) + ',"?*")';
  };
  const dayCount = function (d) {
    const a = L(hc_(HT.W, d)) + '1', b = L(hc_(HT.W, d)) + '2';
    return '=IF(' + a + '>0,' + a + '&"件","")&IF(' + b + '>0,"　未割当"&' + b + ',"")';
  };
  // 印の理由（その行に印があるときだけ）
  const WORD = [['Z', '時刻?'], ['R', '時間が重なる'], ['P', '利用者が重なる'], ['O', '休みの日'], ['H', '勤務時間外'], ['T', '移動が足りない'], ['N', '入れない人'], ['X', '名前が無い']];
  const reason = function (f) {
    let x = f;
    WORD.forEach(function (p) { x = 'SUBSTITUTE(' + x + ',"' + p[0] + '","' + p[1] + '・")'; });
    return 'REGEXREPLACE(' + x + ',"・$","")';
  };
  const parts = [];
  for (let d = 0; d < 7; d++) {
    const f = R(hc_(HT.F, d));
    parts.push('IF(' + f + '="","","' + DAYJ.charAt(d) + ' "&' + reason(f) + '&"　")');
  }
  const dayText = [0, 1, 2, 3, 4, 5, 6].map(function (d) { return R(W.D0 + d); }).join('&');
  const why = '=ARRAYFORMULA(IF(' + TYP + '="",IF(' + dayText + '="","","段の外（整えると入る）"),IF(' + TYP + '<>"V","",REGEXREPLACE(' + parts.join('&') + ',"　$",""))))';
  return { helper: helper, band: band, cntVisit: cntVisit, cntUn: cntUn, dayCount: dayCount, why: why };
}

// 条件付き書式（上のものほど先に効く）
function weekRules_(sh, END, st) {
  const L = colL_, r1 = W.FIRST;
  const board = sh.getRange(r1, W.D0, END - r1 + 1, 7);
  const c0 = L(W.D0) + r1, w0 = L(hc_(HT.W, 0)) + r1, f0 = L(hc_(HT.F, 0)) + r1;
  const tokRe = function (list) { return '"[\\s　](' + list.map(reEsc_).join('|') + ')[\\s　]"'; };
  const has = function (list) { return 'REGEXMATCH(" "&' + c0 + '&" ",' + tokRe(list) + ')'; };
  const groups = { med: [], care: [], other: [] };
  st.insList.forEach(function (k) {
    const t = st.ins[k].type;
    if (st.nonVisit.indexOf(k) >= 0) return;
    if (t === '医' || t === '精') groups.med.push(k); else if (t === '介' || t === '予') groups.care.push(k); else groups.other.push(k);
  });
  const rules = [];
  const add = function (f, bg, fg, opt, range) {
    let b = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(f).setRanges([range || board]);
    if (bg) b = b.setBackground(bg);
    if (fg) b = b.setFontColor(fg);
    if (opt && opt.bold) b = b.setBold(true);
    if (opt && opt.italic) b = b.setItalic(true);
    if (opt && opt.strike) b = b.setStrikethrough(true);
    rules.push(b.build());
  };
  add('=AND($' + L(W.TYP) + r1 + '="",' + c0 + '<>"")', C.yellow, C.yellowText, { bold: true }, sh.getRange(r1, W.D0, END - r1 + 2, 7)); // 挿入した行・表のすぐ下
  add('=AND($' + L(W.TYP) + r1 + '="B",' + c0 + '="休")', C.bandOff, C.sub);
  add('=$' + L(W.TYP) + r1 + '="B"', C.band, C.sub);
  add('=REGEXMATCH(" "&' + c0 + '&" ","[\\s　]休[\\s　]")', C.cancelBg, C.faint, { strike: true });
  add('=REGEXMATCH(' + f0 + '&"","[RPO]")', C.red, C.redText, { bold: true });
  add('=REGEXMATCH(' + f0 + '&"","[HTNZX]")', C.yellow, C.yellowText, { bold: true });
  add('=' + w0 + '="休"', C.offCell, '');
  LABEL_LOOK.forEach(function (x) { add('=' + has(x[0].split('|')), x[1], x[2], { bold: !!x[2] }); });
  [['med', C.med], ['care', C.care], ['other', C.other]].forEach(function (g) {
    if (groups[g[0]].length) add('=AND(' + has(['隔週']) + ',' + has(groups[g[0]]) + ')', g[1], C.sat, { bold: true });
  });
  add('=' + has(['隔週']), '', C.sat, { bold: true });
  if (st.nonVisit.length) add('=' + has(st.nonVisit), C.nonVisit, C.sub, { italic: true });
  [['med', C.med], ['care', C.care], ['other', C.other]].forEach(function (g) {
    if (groups[g[0]].length) add('=' + has(groups[g[0]]), g[1], '');
  });
  add('=$' + L(W.NK) + r1 + '="' + U_KEY + '"', C.uCell, '');
  add('=' + L(W.D0) + '$1=TODAY()', C.todayCell, '');
  add('=' + L(W.D0) + '1=TODAY()', C.today, '#ffffff', { bold: true }, sh.getRange(1, W.D0, 1, 7));
  add('=REGEXMATCH(' + L(W.D0) + '2&"","未割当")', '', C.sun, { bold: true }, sh.getRange(2, W.D0, 1, 7));
  return rules;
}
function reEsc_(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// ===================== 週の表を読む・書く =====================
// light=読むだけ（前の週を参考にするとき）。書き戻す操作では、段の外に書かれた文字も調べる
function readBoard_(sh, st, light) {
  const lr = Math.max(sh.getLastRow(), W.FIRST);
  const v = sh.getRange(1, 1, lr, W.NK).getDisplayValues();
  const start = serialOf_(sh.getRange(1, W.D0).getValue());
  if (start == null) throw userError_('週の表の形が読めません（B1 に週の始まりの日付がありません）。');
  const F = light ? null : sh.getRange(W.FIRST, 1, lr - W.FIRST + 1, W.WHY).getFormulas();
  const isF = function (r, c) { return !!F[r - W.FIRST][c - 1]; };
  const empty7 = function () { return [[], [], [], [], [], [], []]; };
  let last = 0;
  for (let r = W.FIRST; r <= lr; r++) if (v[r - 1][W.TYP - 1]) last = r;
  const blocks = [], strays = [];
  let cur = null, end = W.FIRST - 1, repair = false, hasU = false;
  for (let r = W.FIRST; r <= lr; r++) {
    const row = v[r - 1], typ = row[W.TYP - 1];
    const texts = [];
    for (let d = 0; d < 7; d++) texts.push(String(row[W.D0 - 1 + d]).trim());
    const some = texts.some(function (t) { return t; });
    if (typ === 'B') {
      const key = row[W.NK - 1];
      cur = { kind: key === U_KEY ? 'U' : 'N', name: nt_(row[0]) || key, key: key, band: r, rows: [], days: empty7() };
      if (cur.kind === 'U') hasU = true;
      blocks.push(cur);
      end = r;
      // 件数の行の式が消えていたら直す。予定が上書きされていたら、その人のその日の予定として読む
      if (!light) texts.forEach(function (t, d) {
        if (isF(r, W.D0 + d)) return;
        repair = true;
        if (t && !/^(?:\d{1,2}:\d{2}\S*[\s　]+)?\d+件$/.test(t)) cur.days[d].push(t);
      });
    } else if (typ === 'V' || r < last || some) {
      // 印の無い行：段の途中に挿入した行は、すぐ上の人の予定。表より下に書いた予定は未割当
      if (typ !== 'V') repair = true;
      if (r > last && !hasU) { cur = { kind: 'U', name: '未割当', key: U_KEY, band: 0, rows: [], days: empty7() }; blocks.push(cur); hasU = true; }
      if (!cur) texts.forEach(function (t, d) { if (t) strays.push(colL_(W.D0 + d) + r); });
      else {
        cur.rows.push(r);
        texts.forEach(function (t, d) { if (t) cur.days[d].push(t); });
        end = r;
      }
    }
    if (light) continue;
    // 書き直すと消える文字（名前の列の途中・すきまの列・理由の列）
    if (typ !== 'B' && String(row[0]).trim()) strays.push('A' + r);
    if (String(row[W.SP - 1]).trim()) strays.push(colL_(W.SP) + r);
  }
  if (!blocks.length) throw userError_('週の表の形が読めません。');
  if (!hasU) blocks.push({ kind: 'U', name: '未割当', key: U_KEY, band: 0, rows: [], days: empty7() });
  if (!light) {
    // 理由の列は、1つでも文字を書くと式の全体が #REF! になる
    const why = function (r) { return String(v[r - 1][W.WHY - 1]).trim(); };
    const whyF = isF(W.FIRST, W.WHY);
    if (!whyF) repair = true;
    const blocked = !whyF || /^#REF/.test(why(W.FIRST));
    for (let r = blocked ? (whyF ? W.FIRST + 1 : W.FIRST) : last + 2; r <= lr; r++) if (why(r)) strays.push(colL_(W.WHY) + r);
    if (sh.getLastColumn() > W.NCOL) strays.push(colL_(W.NCOL + 1) + '列より右');
  }
  const board = { sh: sh, name: sh.getName(), start: start, blocks: blocks, end: end, v: v, repair: repair, strays: strays };
  board.snap = snapOf_(v);
  board.orig = JSON.stringify(blocks.map(function (b) { return b.days; }));
  return board;
}
function snapOf_(v) {
  return v.slice(W.FIRST - 1).map(function (r) { return r.slice(W.D0 - 1, W.D0 + 6).join('\t') + '\t' + r[W.TYP - 1]; }).join('\n').replace(/[\t\n]+$/, '');
}
function uIdx_(board) { for (let i = 0; i < board.blocks.length; i++) if (board.blocks[i].kind === 'U') return i; return -1; }

// 表へ書き戻す。行の数が変わらなければ予定の欄だけ、変われば表全体を書き直す（force=整える）
function commit_(ss, board, st, cmd, force) {
  const orig = JSON.parse(board.orig);
  const prev = packBlocks_(board.blocks, orig);
  if (!board.leaveOnly) board.blocks.forEach(function (b) { arrange_(b, st); });
  const full = needsFull_(board, st, force);
  if (full) checkStrays_(board);
  verifyUnchanged_(board);
  backup_(ss, { v: 3, sheetId: board.sh.getSheetId(), sheet: board.name, start: board.start, cmd: cmd, time: Date.now(),
    blocks: prev, after: board.leaveOnly ? prev : packBlocks_(board.blocks), leave: board.leaveOps || null });
  if (board.leaveOps) writeLeave_(ss, planLeave_(ss, board.leaveOps, false));
  writeBoard_(ss, board, st, full);
  SpreadsheetApp.flush();
  ss.getSheetByName(SN.backup).getRange(1, 2).setValue('済'); // 途中で止まったときと見分ける
}
function packBlocks_(blocks, days) {
  return blocks.map(function (b, i) { return { kind: b.kind, name: b.name, key: b.key, days: days ? days[i] : b.days }; });
}
function needsFull_(board, st, force) {
  if (board.leaveOnly) return false;
  return !!(force || board.repair) || !board.blocks.every(function (b) {
    const most = Math.max.apply(null, b.days.map(function (x) { return x.length; }));
    return b.band && b.rows.length === Math.max(most + st.spare, 1);
  });
}
// 書き直すと消えてしまう文字があれば、何も変えずに場所を知らせる
function checkStrays_(board) {
  const x = board.strays;
  if (!x.length) return;
  throw userError_('予定の欄の外に文字があります（' + x.slice(0, 5).join('、') + (x.length > 5 ? ' ほか' : '') + '）。\n予定の欄へ移すか、消してから、もう一度押してください。');
}
function writeBoard_(ss, board, st, full) {
  if (board.leaveOnly) return;
  if (full) { writeWeek_(board.sh, board.start, mergeStaff_(ss, st, board), st); return; }
  board.blocks.forEach(function (b) {
    const g = [];
    for (let k = 0; k < b.rows.length; k++) { const row = []; for (let d = 0; d < 7; d++) row.push(b.days[d][k] || ''); g.push(row); }
    if (g.length) board.sh.getRange(b.rows[0], W.D0, g.length, 7).setValues(g);
  });
}
// 書き直すとき、スタッフの表の並びに合わせる（いなくなった人も予定が残っていれば段を残す）
function mergeStaff_(ss, st, board) {
  let staff = [];
  try { staff = readStaff_(ss).filter(function (s) { return (s.start == null || s.start <= board.start + 6) && (s.end == null || s.end >= board.start); }); } catch (e) { staff = []; }
  const have = {};
  board.blocks.forEach(function (b) { have[b.key] = b; });
  const out = [];
  staff.forEach(function (s) {
    const b = have[s.key];
    out.push({ kind: 'N', name: s.name, key: s.key, days: b ? b.days : [[], [], [], [], [], [], []] });
    if (b) b.used = true;
  });
  board.blocks.forEach(function (b) {
    if (b.used || b.kind === 'U') return;
    if (b.days.some(function (x) { return x.length; }) || !staff.length) out.push({ kind: 'N', name: b.name, key: b.key, days: b.days });
  });
  const U = board.blocks[uIdx_(board)];
  out.push({ kind: 'U', name: '未割当', key: U_KEY, days: U ? U.days : [[], [], [], [], [], [], []] });
  return out;
}
function verifyUnchanged_(board) {
  const lr = Math.max(board.sh.getLastRow(), W.FIRST);
  const v = board.sh.getRange(1, 1, lr, W.NK).getDisplayValues();
  if (snapOf_(v) !== board.snap) throw userError_('処理のあいだに、ほかの人が表を直しました。何も変えていないので、もう一度押してください。');
}
function backup_(ss, data) {
  let sh = ss.getSheetByName(SN.backup);
  if (!sh) { sh = insertSheetQuiet_(ss, SN.backup, ss.getSheets().length); sh.hideSheet(); }
  const json = JSON.stringify(data), parts = [];
  for (let i = 0; i < json.length; i += 40000) parts.push(['#' + json.slice(i, i + 40000)]);
  sh.clearContents();
  if (sh.getMaxRows() < parts.length) sh.insertRowsAfter(sh.getMaxRows(), parts.length - sh.getMaxRows());
  sh.getRange(1, 1, parts.length, 1).setNumberFormat('@').setValues(parts);
}
function readBackup_(ss) {
  const sh = ss.getSheetByName(SN.backup);
  if (!sh || sh.getLastRow() < 1) return null;
  const json = sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(function (r) { return String(r[0]).replace(/^#/, ''); }).join('');
  if (!json) return null;
  try {
    const bk = JSON.parse(json);
    if (bk.v !== 3) return null;
    bk.done = sh.getRange(1, 2).getDisplayValue() === '済';
    return bk;
  } catch (e) { return null; }
}
// 直前の操作で動いた分だけを逆に動かす（操作のあとに手で直した所は、そのまま残す）
function restore_(ss, st, bk) {
  const sh = ss.getSheets().filter(function (s) { return s.getSheetId() === bk.sheetId; })[0];
  if (!sh) throw userError_('元のシート「' + bk.sheet + '」がありません。');
  if (!bk.done) { // 操作が途中で止まっていた：操作の前の表をそのまま書き直す
    if (bk.leave) writeLeave_(ss, planLeave_(ss, bk.leave, true));
    writeWeek_(sh, bk.start, bk.blocks, st);
  } else {
    const board = readBoard_(sh, st);
    const lv = bk.leave ? planLeave_(ss, bk.leave, true) : null;
    const bad = undoMoves_(board, bk, st).concat(lv ? lv.conflicts : []);
    if (bad.length) throw userError_('「' + bk.cmd + '」のあとに直した所があるため、戻せません（' + bad.slice(0, 3).join('、') + (bad.length > 3 ? ' ほか' : '') + '）。\n何も変えていません。手で直してください。');
    board.leaveOnly = JSON.stringify(board.blocks.map(function (b) { return b.days; })) === board.orig;
    if (!board.leaveOnly) board.blocks.forEach(function (b) { arrange_(b, st); });
    const full = needsFull_(board, st, false);
    if (full) checkStrays_(board);
    verifyUnchanged_(board);
    if (lv) writeLeave_(ss, lv);
    writeBoard_(ss, board, st, full);
  }
  ss.getSheetByName(SN.backup).clearContents();
  sh.activate();
  return { log: '「' + bk.cmd + '」の前に戻した' };
}
// 操作の前後の差（増えた予定・減った予定）を board に逆向きに当てる。返すのは、増えた予定がもう見つからない所
function undoMoves_(board, bk, st) {
  const none = [[], [], [], [], [], [], []], bad = [];
  const tidy = function (list) { return list.map(function (t) { return tidyText_(t, st); }).filter(function (t) { return t; }); };
  const minus = function (a, b) { const rest = b.slice(); return a.filter(function (t) { const i = rest.indexOf(t); if (i < 0) return true; rest.splice(i, 1); return false; }); };
  const find = function (blocks, key) { return blocks.filter(function (b) { return b.key === key; })[0]; };
  const keys = [];
  bk.blocks.concat(bk.after).forEach(function (b) { if (keys.indexOf(b.key) < 0) keys.push(b.key); });
  keys.forEach(function (key) {
    const p = find(bk.blocks, key), a = find(bk.after, key);
    for (let d = 0; d < 7; d++) {
      const before = tidy((p ? p.days : none)[d]), after = tidy((a ? a.days : none)[d]);
      const came = minus(after, before), left = minus(before, after);
      if (!came.length && !left.length) continue;
      let cur = find(board.blocks, key);
      if (!cur) { cur = { kind: 'N', name: (p || a).name, key: key, band: 0, rows: [], days: [[], [], [], [], [], [], []] }; board.blocks.splice(uIdx_(board), 0, cur); board.repair = true; }
      came.forEach(function (t) {
        const i = tidyKeep_(cur.days[d], st).indexOf(t);
        if (i < 0) bad.push(cur.name + ' ' + DAYJ.charAt(d) + '曜'); else cur.days[d].splice(i, 1);
      });
      left.forEach(function (t) { cur.days[d].push(t); });
    }
  });
  return bad.filter(function (x, i) { return bad.indexOf(x) === i; });
}
function tidyKeep_(list, st) { return list.map(function (t) { return tidyText_(t, st); }); }

// ===================== 選んだセル =====================
function selCells_(ss, board) {
  const rl = ss.getActiveRangeList();
  if (!rl) return [];
  const ranges = rl.getRanges();
  if (!ranges.length || ranges[0].getSheet().getSheetId() !== board.sh.getSheetId()) return [];
  const loc = {};
  board.blocks.forEach(function (b, bi) {
    if (b.band) loc[b.band] = { b: bi, i: -1 };
    b.rows.forEach(function (r, i) { loc[r] = { b: bi, i: i }; });
  });
  const seen = {}, out = [];
  ranges.forEach(function (rg, gi) {
    const r1 = rg.getRow(), c1 = rg.getColumn(), r2 = r1 + rg.getNumRows() - 1, c2 = c1 + rg.getNumColumns() - 1;
    for (let r = Math.max(r1, W.FIRST); r <= Math.min(r2, board.end); r++) {
      const x = loc[r];
      if (!x) continue;
      for (let c = Math.max(c1, W.D0); c <= Math.min(c2, W.D0 + 6); c++) {
        const k = r + '|' + c;
        if (seen[k]) continue;
        seen[k] = 1;
        out.push({ b: x.b, i: x.i, d: c - W.D0, g: gi, row: r });
      }
    }
  });
  return out;
}
// 表の中の位置 → 予定の文字（段の行の中の順番 i は、表に並んでいる順＝読んだときの順）
function textAt_(board, c) {
  if (c.i < 0) return '';
  const r = board.blocks[c.b].rows[c.i];
  return String(board.v[r - 1][W.D0 - 1 + c.d] || '').trim();
}

// ===================== 操作 =====================
// 入れ替え：Ctrl を押しながら2か所。1件どうし（片方が空なら移動）か、看護師の1日分どうし（同じ日数）
function swap_(ss, board) {
  const cells = selCells_(ss, board);
  const g = {};
  cells.forEach(function (c) { (g[c.g] = g[c.g] || []).push(c); });
  const keys = Object.keys(g);
  if (keys.length !== 2) throw userError_('Ctrl（Mac は ⌘）を押しながら2か所を選んでください。');
  const A = g[keys[0]], B = g[keys[1]];
  const single = function (x) { return x.length === 1 && x[0].i >= 0; };
  if (single(A) && single(B)) {
    const a = A[0], b = B[0];
    const ta = textAt_(board, a), tb = textAt_(board, b);
    const rm = function (c, t) { if (!t) return; const list = board.blocks[c.b].days[c.d]; const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); };
    rm(a, ta); rm(b, tb);
    if (tb) board.blocks[a.b].days[a.d].push(tb);
    if (ta) board.blocks[b.b].days[b.d].push(ta);
    return;
  }
  const span = function (x) {
    const bs = {}, ds = {};
    x.forEach(function (c) { bs[c.b] = 1; ds[c.d] = 1; });
    const b = Object.keys(bs), d = Object.keys(ds).map(Number).sort(function (p, q) { return p - q; });
    return b.length === 1 ? { b: +b[0], days: d } : null;
  };
  const sa = span(A), sb = span(B);
  if (!sa || !sb || sa.days.length !== sb.days.length) throw userError_('1件どうしか、同じ日数どうしを選んでください。');
  for (let i = 0; i < sa.days.length; i++) {
    const x = board.blocks[sa.b].days, y = board.blocks[sb.b].days, da = sa.days[i], db = sb.days[i];
    const tmp = x[da]; x[da] = y[db]; y[db] = tmp;
  }
}
function toUnassigned_(cells, board) {
  const U = board.blocks[uIdx_(board)];
  let n = 0;
  cells.forEach(function (c) {
    const b = board.blocks[c.b];
    if (b.kind === 'U') return;
    const list = b.days[c.d];
    const take = c.i < 0 ? list.slice() : [textAt_(board, c)].filter(function (t) { return t; });
    take.forEach(function (t) {
      const i = list.indexOf(t);
      if (i < 0) return;
      list.splice(i, 1);
      U.days[c.d].push(t);
      n++;
    });
  });
  return n;
}
// 選んだ看護師・日を休みにする（予定は未割当へ移す）。休みの日なら戻す
function toggleOff_(ss, st, board, cells) {
  const ctx = context_(ss, st, board.start);
  const pairs = {};
  cells.forEach(function (c) { const b = board.blocks[c.b]; if (b.kind === 'N') pairs[c.b + '|' + c.d] = c; });
  const keys = Object.keys(pairs);
  if (!keys.length) throw userError_('看護師の段の日を選んでください。');
  const lt = leaveTable_(ss);
  // before/after：その日の休みの表の状態（null=行が無い）
  const toOff = [], ops = [];
  const op = function (serial, b, v) {
    const lv = lt.map[serial + '|' + b.key];
    ops.push({ serial: serial, key: b.key, name: b.name, before: lv ? { v: lv.v, cells: lt.cells(lv.row, serial) } : null, after: v == null ? null : { v: v } });
  };
  keys.forEach(function (k) {
    const c = pairs[k], b = board.blocks[c.b], serial = board.start + c.d;
    const staff = ctx.staff.filter(function (s) { return s.key === b.key; })[0];
    if (!staff) return;
    const h = hoursOf_(staff, ctx.leave, serial, st);
    const lv = ctx.leave[serial + '|' + b.key];
    if (h.off) {
      const back = lv && lv.v === '休' && !hoursOf_(staff, {}, serial, st).off;
      op(serial, b, back ? null : '出');
    } else {
      op(serial, b, '休');
      toOff.push(c);
    }
  });
  const U = board.blocks[uIdx_(board)];
  let moved = 0;
  toOff.forEach(function (c) {
    const list = board.blocks[c.b].days[c.d];
    list.forEach(function (x) { U.days[c.d].push(x); moved++; });
    board.blocks[c.b].days[c.d] = [];
  });
  // 休みの表へは、控えを残してから書く（commit_）
  board.leaveOps = ops;
  board.leaveOnly = !moved;
  return { moved: moved, log: '休' + toOff.length + '・戻す' + (keys.length - toOff.length) };
}
// ---- 休みの表の書き換え（行の番号ではなく、日付と看護師で探す） ----
function leaveTable_(ss) {
  const sh = sheet_(ss, SN.leave), t = table_(sh);
  const cD = col_(t, '日付'), cN = col_(t, '看護師'), cV = col_(t, '休/出');
  if (cD < 0 || cN < 0 || cV < 0) throw userError_('「休み」の1行目に「日付」「看護師」「休/出」の列がありません。');
  const cells = function (row, serial) { // 控えに残せる形（日付は通し番号）
    return t.rows[row - 2].map(function (x, i) { return i === cD ? serial : isDate_(x) ? t.disp[row - 2][i] : x; });
  };
  return { sh: sh, cD: cD, cN: cN, cV: cV, map: readLeave_(ss), cells: cells };
}
// back=元に戻す。conflicts は、操作のあとに別の内容へ変えられていた行
function planLeave_(ss, ops, back) {
  const lt = leaveTable_(ss), out = { lt: lt, sets: [], dels: [], adds: [], conflicts: [] };
  const val = function (x) { return x ? x.v : null; };
  ops.forEach(function (o) {
    const want = back ? o.before : o.after, had = back ? o.after : o.before, cur = lt.map[o.serial + '|' + o.key] || null;
    if (val(cur) === val(want)) return;
    if (val(cur) !== val(had)) { const a = s2ymd_(o.serial); out.conflicts.push('休みの表 ' + a[1] + '/' + a[2] + ' ' + o.name); return; }
    if (!want) out.dels.push(cur.row);
    else if (cur) out.sets.push({ row: cur.row, v: want.v });
    else out.adds.push({ serial: o.serial, name: o.name, v: want.v, cells: want.cells || null });
  });
  return out;
}
function writeLeave_(ss, p) {
  const lt = p.lt, sh = lt.sh;
  p.sets.forEach(function (x) { sh.getRange(x.row, lt.cV + 1).setValue(x.v); });
  p.dels.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  if (!p.adds.length) return;
  const lc = Math.max(sh.getLastColumn(), 3);
  const rows = p.adds.map(function (a) {
    const r = [];
    for (let i = 0; i < lc; i++) r.push(a.cells && a.cells[i] != null ? a.cells[i] : '');
    r[lt.cD] = a.serial; r[lt.cN] = a.name; r[lt.cV] = a.v;
    return r;
  });
  const at = sh.getLastRow() + 1;
  if (sh.getMaxRows() < at + rows.length - 1) sh.insertRowsAfter(sh.getMaxRows(), at + rows.length - 1 - sh.getMaxRows());
  sh.getRange(at, lt.cD + 1, rows.length, 1).setNumberFormat('yyyy/m/d(ddd)');
  sh.getRange(at, 1, rows.length, lc).setValues(rows);
}

// 置けない理由（置けるなら ''）。soft=週を作るとき（午前・午後の上限は見ない）
function whyNot_(board, bi, d, it, st, ctx, soft) {
  const b = board.blocks[bi], h = (ctx.hours[b.key] || [])[d];
  if (!h || h.off) return '休み';
  if (it.s == null) return '時刻が読めない';
  if (it.s < h.s || it.e > h.e) return '勤務時間外';
  const pt = ctx.pats[it.key];
  if (pt && pt.ng.indexOf(b.key) >= 0) return '入れない人';
  const items = b.days[d].map(function (t) { return parseItem_(t, st); }).filter(function (x) { return !x.cancelled && x.s != null; });
  if (items.some(function (x) { return x.s < it.e && x.e > it.s; })) return '時間が重なる';
  if (!soft) {
    const nAm = items.filter(function (x) { return x.s < st.pmStart; }).length, nPm = items.length - nAm;
    if (it.s < st.pmStart ? nAm >= st.amSlots : nPm >= st.pmSlots) return '件数が上限';
  }
  const area = function (x) { const p = ctx.pats[x.key]; return p ? p.area : ''; };
  const a = area(it);
  for (let i = 0; i < items.length; i++) {
    const x = items[i];
    if (x.e <= it.s && it.s - x.e < travelNeed_(area(x), a, st, ctx.travel)) return '移動が足りない';
    if (x.s >= it.e && x.s - it.e < travelNeed_(a, area(x), st, ctx.travel)) return '移動が足りない';
  }
  return '';
}
function patientBusy_(board, d, it, st) {
  return board.blocks.some(function (b) {
    if (b.kind !== 'N') return false;
    return b.days[d].some(function (t) {
      const x = parseItem_(t, st);
      return x.key === it.key && !x.cancelled && !x.accompany && x.s != null && x.s < it.e && x.e > it.s;
    });
  });
}
// 未割当を自動で割り当てる：担当希望 → 前後に余裕がある人 → 件数の少ない人 → 表示順
function autoAssign_(board, st, ctx) {
  const ui = uIdx_(board), U = board.blocks[ui];
  let moved = 0, left = 0;
  for (let d = 0; d < 7; d++) {
    const list = U.days[d].map(function (t, i) { return { t: t, i: i, it: parseItem_(t, st) }; });
    list.sort(function (a, b) { return (a.it.s == null ? 1e6 : a.it.s) - (b.it.s == null ? 1e6 : b.it.s) || a.i - b.i; });
    const keep = [];
    list.forEach(function (x) {
      const it = x.it;
      if (it.cancelled || it.nonVisit || it.s == null || (it.key && !it.accompany && patientBusy_(board, d, it, st))) { keep.push(x.t); left++; return; }
      const pt = ctx.pats[it.key];
      let best = null;
      board.blocks.forEach(function (b, bi) {
        if (b.kind !== 'N' || whyNot_(board, bi, d, it, st, ctx, false)) return;
        const items = b.days[d].map(function (t) { return parseItem_(t, st); }).filter(function (y) { return !y.cancelled && y.s != null; });
        let gap = Infinity;
        items.forEach(function (y) { if (y.e <= it.s) gap = Math.min(gap, it.s - y.e); if (y.s >= it.e) gap = Math.min(gap, y.s - it.e); });
        const c = { bi: bi, pref: pt && pt.pref.indexOf(b.key) >= 0 ? 0 : 1, tier: gap >= st.travel ? 0 : 1, n: items.filter(function (y) { return !y.nonVisit; }).length };
        if (!best || c.pref < best.pref || (c.pref === best.pref && (c.tier < best.tier || (c.tier === best.tier && c.n < best.n)))) best = c;
      });
      if (!best) { keep.push(x.t); left++; return; }
      board.blocks[best.bi].days[d].push(x.t);
      moved++;
    });
    U.days[d] = keep;
  }
  return { moved: moved, left: left };
}
// 月の予定にあって週の表に無いもの
function missingOf_(board, plan, st) {
  const s0 = board.start;
  const inWeek = plan.filter(function (p) { return p.date != null && p.date >= s0 && p.date <= s0 + 6; });
  const bm = {};
  board.blocks.forEach(function (b) {
    for (let d = 0; d < 7; d++) b.days[d].forEach(function (t) {
      const it = parseItem_(t, st);
      if (!it.key) return;
      (bm[it.key + '|' + d] = bm[it.key + '|' + d] || []).push(it);
    });
  });
  const miss = [];
  inWeek.forEach(function (p) {
    const list = bm[nameKey_(p.name) + '|' + (p.date - s0)] || [];
    let best = -1, bd = Infinity;
    list.forEach(function (x, i) {
      if (x.used) return;
      const dist = p.s != null && x.s != null ? Math.abs(p.s - x.s) : 0;
      if (dist < bd) { bd = dist; best = i; }
    });
    if (best >= 0) list[best].used = true; else miss.push(p);
  });
  return miss;
}

// ===================== 初期設定 =====================
function setup_(ss) {
  TZ_ = ss.getSpreadsheetTimeZone();
  try { if (ss.getSpreadsheetLocale() !== 'ja_JP') ss.setSpreadsheetLocale('ja_JP'); } catch (e) { /* 変えられなくても続ける */ }
  const mk = function (name, hdr, widths, fill) {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name, ss.getSheets().length);
      if (hdr) {
        sh.getRange(1, 1, 1, hdr.length).setValues([hdr]).setFontWeight('bold').setBackground(C.head).setFontColor(C.headText);
        sh.setFrozenRows(1);
        if (widths) widths.forEach(function (w, i) { if (w) sh.setColumnWidth(i + 1, w); });
      }
      if (fill) fill(sh);
    }
    return sh;
  };
  mk(SN.view, null, null, null);
  mk(SN.plan, HEADERS.plan, [70, 90, 120, 60, 50, 70, 200, 60], function (sh) { sh.hideColumns(8); sh.getRange('B2:B').setNumberFormat('m/d(ddd)'); });
  mk(SN.rules, HEADERS.rules, [120, 70, 60, 60, 70, 60, 70, 60, 50, 60, 160, 50, 60], function (sh) {
    sh.getRange('L2:L300').insertCheckboxes();
    sh.hideColumns(13);
    validationList_(sh.getRange('B2:B'), ['毎週', '隔週1/3', '隔週2/4', '隔週1/3/5', '月1', '月2', '2ヶ月', '3ヶ月', '特指', '臨時']);
  });
  mk(SN.pats, HEADERS.pats, [120, 60, 60, 200, 90, 90, 80, 80, 40, 110, 90, 160], function (sh) {
    sh.getRange('I2:I300').insertCheckboxes();
    sh.getRange('G2:H').setNumberFormat('yyyy/m/d');
  });
  mk(SN.staff, HEADERS.staff, [50, 90, 90, 90, 90, 90, 90, 90, 90, 80, 80, 160], function (sh) { sh.getRange('J2:K').setNumberFormat('yyyy/m/d'); });
  mk(SN.leave, HEADERS.leave, [110, 90, 90, 200], function (sh) {
    sh.getRange('A2:A').setNumberFormat('yyyy/m/d(ddd)');
    validationList_(sh.getRange('C2:C'), ['休', '出']);
    const rule = SpreadsheetApp.newDataValidation().requireValueInRange(ss.getSheetByName(SN.staff).getRange('B2:B80'), true).setAllowInvalid(true).build();
    sh.getRange('B2:B').setDataValidation(rule);
    const dv = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build();
    sh.getRange('A2:A').setDataValidation(dv);
  });
  mk(SN.travel, HEADERS.travel, [90, 90, 60], null);
  mk(SN.choice, HEADERS.choice, [80, 20, 70, 50, 60], function (sh) {
    const n = Math.max(DEFAULT_CHOICES.labels.length, DEFAULT_CHOICES.ins.length), rows = [];
    for (let i = 0; i < n; i++) { const a = DEFAULT_CHOICES.labels[i] || '', b = DEFAULT_CHOICES.ins[i] || ['', '', '']; rows.push([a, '', b[0], b[1], b[2]]); }
    sh.getRange(2, 1, rows.length, 5).setValues(rows);
  });
  mk(SN.conf, HEADERS.conf, [190, 230], function (sh) {
    sh.getRange(2, 1, CONF_DEFAULT.length, 2).setNumberFormat('@').setValues(CONF_DEFAULT.map(function (r) { return [r[0], String(r[1])]; }));
  });
  rulesDropdowns_(ss);
  buildRef_(ss);
  buildView_(ss);
  // 最初から入っている空の「シート1」を消す
  ss.getSheets().forEach(function (sh) {
    if (/^(シート|Sheet)\d+$/.test(sh.getName()) && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}
// 訪問の決まり：利用者名と保険もプルダウンにする（打ち間違いを防ぐ。表に無い値も入れられる）。見出しの名前で列を探す
function rulesDropdowns_(ss) {
  const rs = ss.getSheetByName(SN.rules), ps = ss.getSheetByName(SN.pats), cs = ss.getSheetByName(SN.choice);
  if (!rs || !ps || !cs) return;
  const colOf = function (sh, name) {
    const h = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0].map(nt_);
    return h.indexOf(name) + 1;
  };
  const rName = colOf(rs, '利用者名'), rIns = colOf(rs, '保険'), pName = colOf(ps, '利用者名'), cIns = colOf(cs, '保険');
  const inRange = function (src) { return SpreadsheetApp.newDataValidation().requireValueInRange(src, true).setAllowInvalid(true).build(); };
  if (rName && pName) rs.getRange(2, rName, 799, 1).setDataValidation(inRange(ps.getRange(2, pName, 799, 1)));
  if (rIns && cIns) rs.getRange(2, rIns, 799, 1).setDataValidation(inRange(cs.getRange(2, cIns, 59, 1)));
}
function validationList_(rg, list) {
  rg.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(true).build());
}
// 隠しシート「_参照」：週の表の数式が見る値を、見出しの名前で探してまとめる（列を足しても崩れない）
function buildRef_(ss) {
  let sh = ss.getSheetByName(SN.ref);
  if (!sh) { sh = insertSheetQuiet_(ss, SN.ref, ss.getSheets().length); }
  sh.clear();
  if (sh.getMaxRows() < 1200) sh.insertRowsAfter(sh.getMaxRows(), 1200 - sh.getMaxRows());
  if (sh.getMaxColumns() < 27) sh.insertColumnsAfter(sh.getMaxColumns(), 27 - sh.getMaxColumns());
  const q = function (s) { return "'" + s + "'!"; };
  const byHdr = function (sheet, name, rows) {
    return 'INDEX(' + q(sheet) + '$A$2:$Z$' + rows + ',0,MATCH("' + name + '",' + q(sheet) + '$A$1:$Z$1,0))';
  };
  const P = SN.pats, S = SN.staff, LV = SN.leave, T = SN.travel, CH = SN.choice, CF = SN.conf;
  const f = {};
  f.A = '=ARRAYFORMULA(IFERROR(REGEXREPLACE(' + byHdr(P, '利用者名', 800) + '&"","[\\s　]",""),""))';
  f.B = '=ARRAYFORMULA(IF($A$2:$A$800="","",IFERROR(TRIM(' + byHdr(P, 'エリア', 800) + '&""),"")))';
  f.C = '=ARRAYFORMULA(IF($A$2:$A$800="","",","&IFERROR(REGEXREPLACE(REGEXREPLACE(' + byHdr(P, '入れない人', 800) + '&"","[\\s　]",""),"[、,，・/／]+",","),"")&","))';
  f.D = '=ARRAYFORMULA(IF($A$2:$A$800="","",IFERROR(TRIM(' + byHdr(P, '住所', 800) + '&""),"")))';
  f.G = '=ARRAYFORMULA(IFERROR(REGEXREPLACE(' + byHdr(S, '氏名', 80) + '&"","[\\s　]",""),""))';
  for (let d = 0; d < 7; d++) {
    f[colL_(8 + d)] = '=ARRAYFORMULA(IF($G$2:$G$80="","",IFERROR(TRIM(' + byHdr(S, DAYJ.charAt(d), 80) + '&""),"")))';
  }
  f.P = '=ARRAYFORMULA(IFERROR(IF(' + byHdr(LV, '日付', 1000) + '="","",INT(' + byHdr(LV, '日付', 1000) + ')&"|"&REGEXREPLACE(' + byHdr(LV, '看護師', 1000) + '&"","[\\s　]","")),""))';
  f.Q = '=ARRAYFORMULA(IF($P$2:$P$1000="","",IFERROR(TRIM(' + byHdr(LV, '休/出', 1000) + '&""),"")))';
  f.S = '=IFERROR(VSTACK(ARRAYFORMULA(IF(' + q(T) + '$A$2:$A$600="","",TRIM(' + q(T) + '$A$2:$A$600)&"|"&TRIM(' + q(T) + '$B$2:$B$600))),' +
    'ARRAYFORMULA(IF(' + q(T) + '$A$2:$A$600="","",TRIM(' + q(T) + '$B$2:$B$600)&"|"&TRIM(' + q(T) + '$A$2:$A$600)))),"")';
  f.T = '=IFERROR(VSTACK(ARRAYFORMULA(IF(' + q(T) + '$A$2:$A$600="","",' + q(T) + '$C$2:$C$600)),ARRAYFORMULA(IF(' + q(T) + '$A$2:$A$600="","",' + q(T) + '$C$2:$C$600))),"")';
  f.V = '=ARRAYFORMULA(IFERROR(TRIM(' + byHdr(CH, '保険', 60) + '&""),""))';
  f.W = '=ARRAYFORMULA(IF($V$2:$V$60="","",IFERROR(VALUE(' + byHdr(CH, '所要分', 60) + '&""),$Y$6)))';
  const conf = function (name, def, isNum) {
    const v = 'IFERROR(VLOOKUP("' + name + '",' + q(CF) + '$A:$B,2,FALSE)&"","")';
    return isNum ? '=IFERROR(VALUE(' + v + '),' + def + ')' : '=LET(x,TRIM(' + v + '),IF(x="","' + def + '",x))';
  };
  const Y = [
    ['ふだんの勤務時間', conf('ふだんの勤務時間', '9:00-18:00')],
    ['最低の空き', conf('最低の空き（分）', 15, true)],
    ['同じエリア', conf('同じエリアの移動（分）', 10, true)],
    ['違うエリア', conf('違うエリアの移動（分）', 20, true)],
    ['所要分', conf('時間が無いときの所要分', 60, true)],
    ['保険', '=LET(x,TEXTJOIN("|",TRUE,$V$2:$V$60),IF(x="","#なし#",x))'],
    ['ラベル', '=LET(x,TEXTJOIN("|",TRUE,ARRAYFORMULA(IFERROR(TRIM(' + byHdr(CH, 'ラベル', 60) + '&""),""))),IF(x="","#なし#",x))'],
    ['訪問でない', '=LET(x,REGEXREPLACE(TRIM(REGEXREPLACE(IFERROR(VLOOKUP("訪問でない予定のラベル",' + q(CF) + '$A:$B,2,FALSE)&"",""),"[、,，・/／\\s　]+"," "))," ","|"),IF(x="","#なし#",x))']
  ];
  const hdr = ['利用者', 'エリア', '入れない人', '住所', '', '', '看護師', '日', '月', '火', '水', '木', '金', '土', '', '休みの鍵', '休/出', '', '移動の鍵', '分', '', '保険', '所要分', '設定', '', '', '週'];
  sh.getRange(1, 1, 1, hdr.length).setValues([hdr]);
  Object.keys(f).forEach(function (c) { sh.getRange(c + '2').setFormula(f[c]); });
  sh.getRange(2, 24, Y.length, 2).setValues(Y);
  sh.hideSheet();
  refreshWeekList_(ss);
}
function refreshWeekList_(ss) {
  const sh = ss.getSheetByName(SN.ref);
  if (!sh) return;
  const names = listWeeks_(ss).map(function (w) { return [w.name]; });
  sh.getRange(2, 27, 100, 1).clearContent();
  if (names.length) sh.getRange(2, 27, names.length, 1).setValues(names.slice(0, 100));
}
// 「個人の予定」：看護師と週を選ぶと、その人の1週間が縦に並ぶ（スマホ向け・式だけ）
function buildView_(ss) {
  const sh = ss.getSheetByName(SN.view);
  if (!sh) return;
  sh.clear();
  const S0 = hc_(HT.S, 0), K0 = hc_(HT.K, 0), W0 = hc_(HT.W, 0);
  const rows = 400;
  const col = function (c) { return 'INDIRECT(shn&ADDRESS(' + W.FIRST + ',' + c + '+dd,4)&":"&ADDRESS(' + rows + ',' + c + '+dd,4))'; };
  const R = "'" + SN.ref + "'!";
  const f = '=LET(wk,IF($B$1="",' + R + '$AA$2,$B$1),shn,"\'"&wk&"\'!",nkey,REGEXREPLACE($A$1&"","[\\s　]",""),' +
    'start0,INDIRECT(shn&"B1"),mcol,INDIRECT(shn&"M' + W.FIRST + ':M' + rows + '"),tcol,INDIRECT(shn&"L' + W.FIRST + ':L' + rows + '"),' +
    'dayf,LAMBDA(dd,LET(cc,' + col(W.D0) + ',sv,' + col(S0) + ',kv,' + col(K0) + ',wv,' + col(W0) + ',' +
    'wtx,IFERROR(INDEX(FILTER(wv,mcol=nkey,tcol="B"),1),""),cnt,SUMPRODUCT((mcol=nkey)*(tcol="V")*(kv<>"")),' +
    'addr,IFERROR(TEXTJOIN("/",TRUE,ARRAYFORMULA(IFERROR(ENCODEURL(VLOOKUP(SORT(FILTER(REGEXREPLACE(kv,"#同$",""),mcol=nkey,tcol="V",kv<>""),FILTER(sv,mcol=nkey,tcol="V",kv<>""),TRUE),{' + R + '$A$2:$A$800,' + R + '$D$2:$D$800},2,FALSE)),""))),""),' +
    'head,{TEXT(start0+dd,"m/d")&"("&MID("日月火水木金土",dd+1,1)&")",IF(wtx="休","休み",wtx&IF(cnt>0,"　"&cnt&"件","")),IF(addr="","","https://www.google.com/maps/dir/"&addr)},' +
    // 時刻はセルの文から取る（お休みにした予定も時刻の順に並べるため）
    'hhv,ARRAYFORMULA(IFERROR(VALUE(REGEXEXTRACT(cc&"","^[\\s　]*(\\d{1,2})[:：]")),"")),' +
    'mmv,ARRAYFORMULA(IFERROR(REGEXEXTRACT(cc&"","^[\\s　]*\\d{1,2}[:：](\\d{2})"),"")),' +
    'items,IFERROR(SORT(FILTER({ARRAYFORMULA(IF(hhv="","",hhv&":"&mmv)),ARRAYFORMULA(REGEXREPLACE(cc&"","^[\\s　]*\\d{1,2}[:：]\\d{2}[\\s　]*","")),ARRAYFORMULA(IF(cc="","",""))},mcol=nkey,tcol="V",cc<>""),' +
    'FILTER(ARRAYFORMULA(IF(hhv="",9999,hhv*60+IFERROR(VALUE(mmv),0))),mcol=nkey,tcol="V",cc<>""),TRUE),{"","",""}),' +
    'vcnt,SUMPRODUCT((mcol=nkey)*(tcol="V")*(cc<>"")),' +
    'IF(vcnt=0,head,VSTACK(head,items)))),' +
    'IFERROR(VSTACK(dayf(0),dayf(1),dayf(2),dayf(3),dayf(4),dayf(5),dayf(6)),""))';
  // スマホの画面幅（約360px）に収める：A1＝看護師、B1＝週（空なら一番新しい週）。どちらもプルダウン。
  // 計算は隠した列（D〜F）に出し、A・B はそれを写す。地図のリンクは配列の中だと押せなくなるので、C列に1セルずつ置く
  sh.getRange('A1:D2').clearDataValidations();
  sh.getRange('A1:C1').setFontWeight('bold').setFontSize(12).setBackground(C.head).setVerticalAlignment('middle');
  const st = ss.getSheetByName(SN.staff);
  if (st) sh.getRange('A1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(st.getRange('B2:B80'), true).build());
  const ref = ss.getSheetByName(SN.ref);
  if (ref) sh.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(ref.getRange('AA2:AA101'), true).build());
  sh.getRange('D2').setFormula(f);
  sh.getRange('A2').setFormula('=ARRAYFORMULA(D2:E300)');
  const links = [];
  for (let r = 2; r <= VIEW_LINKS + 1; r++) links.push(['=IF(F' + r + '="","",HYPERLINK(F' + r + ',"地図"))']);
  sh.getRange(2, 3, links.length, 1).setFormulas(links);
  sh.setColumnWidth(1, 70);
  sh.setColumnWidth(2, 245);
  sh.setColumnWidth(3, 45);
  sh.hideColumns(4, 3);
  sh.setRowHeight(1, 32);
  sh.setFrozenRows(1);
  sh.getRange('A2:C300').setFontSize(11).setVerticalAlignment('middle');
  sh.getRange('B2:B300').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
  const rg = sh.getRange('A2:C300');
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=REGEXMATCH($A2&"","^\\d{1,2}/\\d{1,2}\\(")').setBackground(C.head).setBold(true).setRanges([rg]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=REGEXMATCH($B2&"","[\\s　]休[\\s　]|[\\s　]休$")').setStrikethrough(true).setFontColor(C.faint).setRanges([rg]).build()
  ]);
  sh.setHiddenGridlines(true);
}

// ===================== 見本のデータ（名前はすべて架空） =====================
function sampleData_(start) {
  const fam = ['佐々木', '山口', '松本', '井上', '木村', '林', '清水', '山崎', '森', '池田', '橋本', '阿部', '石川', '前田', '藤田', '小川', '岡田', '後藤', '長谷川', '村上', '近藤', '石井', '坂本', '遠藤', '青木', '藤井', '西村', '福田', '太田', '三浦'];
  const giv = ['ハル', '茂', '幸子', '和夫', '節子', '勇', '久子', '正雄', 'トシ', '実', '千代子', '博', '文子', '清', '恵子', '登', 'キミ', '豊', '洋子', '武'];
  const areas = ['北', '南', '東', '西', '中央'];
  const nurses = [['佐藤', '○', '○', '○', '○', '○', ''], ['鈴木', '○', '○', '○', '○', '○', ''], ['高橋', '○', '○', '○', '○', '○', ''],
    ['田中', '○', '○', '13:00-18:00', '○', '○', ''], ['伊藤', '○', '○', '', '○', '○', '9:00-15:00'], ['渡辺', '9:00-16:00', '', '9:00-16:00', '', '9:00-16:00', '']];
  const pats = [], rules = [];
  let seed = 7;
  const rnd = function (n) { seed = (seed * 9301 + 49297) % 233280; return Math.floor(seed / 233280 * n); };
  const times = ['9:00', '9:30', '10:30', '11:00', '13:30', '14:00', '15:00', '15:30', '16:30'];
  for (let i = 0; i < 48; i++) {
    const name = fam[i % fam.length] + giv[(i * 7) % giv.length];
    const med = i % 3 === 0;
    const area = areas[rnd(areas.length)];
    const pref = i % 5 === 0 ? nurses[i % nurses.length][0] : '';
    const ng = i % 11 === 4 ? nurses[(i + 2) % nurses.length][0] : '';
    pats.push([name, med ? '医療' : '介護', area, '', pref, ng, '', '', i % 6 === 0, '', '', '']);
    const D5 = '月火水木金';
    const wd = D5.charAt(i % 5) + (i % 2 === 0 ? D5.charAt((i + 2) % 5) : '') + (i % 6 === 0 ? D5.charAt((i + 4) % 5) : '');
    const freq = i % 13 === 5 ? '隔週1/3' : i % 17 === 3 ? '月2' : '毎週';
    const ins = med ? '医療' : (i % 4 === 1 ? '介2' : '介3');
    rules.push([name, freq, wd, '', '', '', times[rnd(times.length)], '', ins, '', '', false, '']);
  }
  rules.push(['ステーション会議', '毎週', '水', '', '', '', '17:00', '30', '', '会議', '', false, '']);
  const staff = nurses.map(function (n, i) { return [i + 1, n[0], '', n[1], n[2], n[3], n[4], n[5], n[6], '', '', '']; });
  const travel = [['北', '南', 25], ['東', '西', 25], ['北', '中央', 15], ['南', '中央', 15], ['東', '中央', 15], ['西', '中央', 15]];
  const leave = [[start + 3, '高橋', '休', '']];
  return { pats: pats, rules: rules, staff: staff, travel: travel, leave: leave };
}
function sample_(ss) {
  TZ_ = ss.getSpreadsheetTimeZone();
  const today = serialOf_(new Date(), TZ_), start = today - wd_(today);
  const data = sampleData_(start);
  const put = function (name, rows) {
    const sh = sheet_(ss, name);
    const lr = sh.getLastRow();
    if (lr > 1) sh.getRange(2, 1, lr - 1, Math.max(sh.getLastColumn(), 1)).clearContent();
    if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  };
  put(SN.pats, data.pats); put(SN.rules, data.rules); put(SN.staff, data.staff); put(SN.travel, data.travel); put(SN.leave, data.leave);
  put(SN.plan, []);
  listWeeks_(ss).forEach(function (w) { ss.deleteSheet(w.sh); });
  const st = settings_(ss);
  [start - 7, start].forEach(function (s0) {
    makeWeek_(ss, st, s0);
    const board = readBoard_(activeWeek_(ss), st);
    autoAssign_(board, st, context_(ss, st, s0));
    commit_(ss, board, st, '見本');
  });
  const sh = activeWeek_(ss);
  ss.getSheetByName(SN.backup) && ss.getSheetByName(SN.backup).clearContents();
  const v = ss.getSheetByName(SN.view);
  if (v) { v.getRange('A1').setValue(data.staff[0][1]); v.getRange('B1').setValue(sh.getName()); }
}

// ===================== 動作チェック =====================
function selfCheck_(ss) {
  const out = [];
  const ok = function (name, cond) { out.push((cond ? 'OK  ' : 'NG  ') + name); };
  const st = settings_(ss);
  const it = parseItem_('介3　9時半 山田 花子 月1 ／鍵は玄関', st);
  ok('1件の読み取り', it.s === 570 && it.ins === '介3' && it.name === '山田 花子' && it.labels[0] === '月1' && it.memo === '鍵は玄関');
  ok('1件の書き方', fmtItem_(it) === '9:30 介3 山田 花子 月1 ／鍵は玄関');
  ok('保険の長さ', parseItem_('9:00 介2 A', st).e === 570 && parseItem_('9:00 医療 A', st).e === 600);
  ok('お休み', parseItem_('9:00 介3 A 休', st).cancelled === true);
  Object.keys(SN).forEach(function (k) { if (['log', 'backup'].indexOf(k) < 0) ok('シート「' + SN[k] + '」', !!ss.getSheetByName(SN[k])); });
  const weeks = listWeeks_(ss);
  ok('週の表がある', weeks.length > 0);
  if (weeks.length) {
    const sh = weeks[0].sh;
    const f = sh.getRange(W.FIRST, W.H0, 1, W.NT * 7).getFormulas()[0];
    ok('週の表の式（' + weeks[0].name + '）', f.every(function (x) { return /^=ARRAYFORMULA/.test(x); }));
    const err = sh.getRange(W.FIRST, W.H0, Math.max(1, sh.getLastRow() - W.FIRST + 1), W.NT * 7).getDisplayValues()
      .some(function (r) { return r.some(function (x) { return /^#(REF|VALUE|N\/A|ERROR|NAME)/.test(x); }); });
    ok('式の結果にエラーが無い', !err);
  }
  out.push('', 'v' + VERSION);
  return out;
}
