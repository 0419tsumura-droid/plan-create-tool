// Apps Script の SpreadsheetApp などを、テストに要る分だけ真似たもの（数式は計算しない）
'use strict';

function colNum(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
function parseA1(a1) {
  const m = a1.match(/^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/);
  if (!m) throw new Error('bad A1 ' + a1);
  const c1 = colNum(m[1]), r1 = m[2] ? +m[2] : 1;
  const c2 = m[3] ? colNum(m[3]) : c1;
  const r2 = m[4] ? +m[4] : (m[3] ? null : (m[2] ? r1 : null));
  return { r1, c1, r2, c2 };
}
const chain = new Proxy({}, { get: (t, k) => (k === 'build' ? () => ({ built: true }) : () => chain) });

class Cell { constructor() { this.v = ''; this.f = ''; this.fmt = {}; } }

class Sheet {
  constructor(ss, name, id) {
    this.ss = ss; this.name = name; this.id = id; this.rows = 1000; this.cols = 26;
    this.cells = new Map(); this.cf = []; this.prot = []; this.hidden = false; this.widths = {}; this.heights = {};
    this.frozenRows = 0; this.frozenCols = 0; this.merges = []; this.validation = {};
  }
  key(r, c) { return r + ',' + c; }
  cell(r, c, make) {
    const k = this.key(r, c);
    let x = this.cells.get(k);
    if (!x && make) { x = new Cell(); this.cells.set(k, x); }
    return x;
  }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getSheetId() { return this.id; }
  getIndex() { return this.ss.sheets.indexOf(this) + 1; }
  getParent() { return this.ss; }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const p = parseA1(a);
      const r2 = p.r2 == null ? this.rows : p.r2;
      return new Range(this, p.r1, p.c1, r2 - p.r1 + 1, p.c2 - p.c1 + 1);
    }
    return new Range(this, a, b, c || 1, d || 1);
  }
  getLastRow() { let m = 0; for (const [k, x] of this.cells) if (x.v !== '' && x.v !== null || x.f) m = Math.max(m, +k.split(',')[0]); return m; }
  getLastColumn() { let m = 0; for (const [k, x] of this.cells) if (x.v !== '' && x.v !== null || x.f) m = Math.max(m, +k.split(',')[1]); return m; }
  getMaxRows() { return this.rows; }
  getMaxColumns() { return this.cols; }
  shiftRows(at, k) { // at: 最初にずれる行, k>0 で下へ、k<0 で消す
    const nm = new Map();
    for (const [key, x] of this.cells) {
      const [r, c] = key.split(',').map(Number);
      if (r < at) nm.set(key, x);
      else if (k < 0 && r < at - k) continue;
      else nm.set((r + k) + ',' + c, x);
    }
    this.cells = nm;
  }
  insertRowsAfter(r, k) { this.shiftRows(r + 1, k); this.rows += k; return this; }
  insertRowsBefore(r, k) { this.shiftRows(r, k); this.rows += k; return this; }
  deleteRows(r, k) { this.shiftRows(r, -k); this.rows -= k; return this; }
  deleteRow(r) { return this.deleteRows(r, 1); }
  insertColumnsAfter(c, k) { this.cols += k; return this; }
  deleteColumns(c, k) {
    for (const key of [...this.cells.keys()]) { const cc = +key.split(',')[1]; if (cc >= c) this.cells.delete(key); }
    this.cols -= k; return this;
  }
  clear() { this.cells = new Map(); this.merges = []; return this; }
  clearContents() { for (const x of this.cells.values()) { x.v = ''; x.f = ''; } return this; }
  clearConditionalFormatRules() { this.cf = []; return this; }
  setConditionalFormatRules(r) { this.cf = r.slice(); return this; }
  getConditionalFormatRules() { return this.cf.slice(); }
  getProtections() { return this.prot.slice(); }
  setColumnWidth(c, w) { this.widths[c] = w; return this; }
  setColumnWidths(c, n, w) { for (let i = 0; i < n; i++) this.widths[c + i] = w; return this; }
  setRowHeight(r, h) { this.heights[r] = h; return this; }
  setRowHeights(r, n, h) { for (let i = 0; i < n; i++) this.heights[r + i] = h; return this; }
  setFrozenRows(n) { this.frozenRows = n; return this; }
  setFrozenColumns(n) { this.frozenCols = n; return this; }
  setHiddenGridlines() { return this; }
  hideColumns(c, n) { this.hiddenCols = [c, n || 1]; return this; }
  hideSheet() { this.hidden = true; return this; }
  isSheetHidden() { return this.hidden; }
  activate() { this.ss.active = this; return this; }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((v, i) => { this.cell(r, i + 1, true).v = v; }); return this; }
  setTabColor() { return this; }
}

class Range {
  constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  getSheet() { return this.sh; }
  getRow() { return this.r; }
  getColumn() { return this.c; }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  each(fn) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) fn(this.r + i, this.c + j, i, j); }
  grid(fn) { const out = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) row.push(fn(this.r + i, this.c + j)); out.push(row); } return out; }
  getValues() { return this.grid((r, c) => { const x = this.sh.cell(r, c); return x ? (x.f ? '' : x.v) : ''; }); }
  getDisplayValues() {
    return this.grid((r, c) => {
      const x = this.sh.cell(r, c);
      if (!x || x.f) return '';
      if (x.v instanceof Date) return x.v.toISOString();
      return x.v === null || x.v === undefined ? '' : String(x.v);
    });
  }
  getFormulas() { return this.grid((r, c) => { const x = this.sh.cell(r, c); return x ? x.f : ''; }); }
  getValue() { return this.getValues()[0][0]; }
  getDisplayValue() { return this.getDisplayValues()[0][0]; }
  setValues(v) {
    if (v.length !== this.nr || v[0].length !== this.nc) throw new Error(`setValues size ${v.length}x${v[0].length} != ${this.nr}x${this.nc} at ${this.sh.name}`);
    this.each((r, c, i, j) => {
      const x = this.sh.cell(r, c, true), val = v[i][j];
      if (typeof val === 'string' && val.charAt(0) === '=') {
        if ((x.fmt.nf || '') === '@') { x.v = val; x.f = ''; } else { x.f = val; x.v = ''; }
      } else { x.v = val; x.f = ''; }
    });
    return this;
  }
  setValue(v) { return this.setValues([[v]]); }
  setFormula(f) { this.each((r, c) => { const x = this.sh.cell(r, c, true); x.f = f; x.v = ''; }); return this; }
  setFormulas(f) { this.each((r, c, i, j) => { const x = this.sh.cell(r, c, true); x.f = f[i][j]; x.v = ''; }); return this; }
  clearContent() { this.each((r, c) => { const x = this.sh.cell(r, c); if (x) { x.v = ''; x.f = ''; } }); return this; }
  fmt(k, v) { this.each((r, c) => { this.sh.cell(r, c, true).fmt[k] = v; }); return this; }
  setNumberFormat(f) { return this.fmt('nf', f); }
  setBackground(b) { return this.fmt('bg', b); }
  setBackgrounds(b) { this.each((r, c, i, j) => { this.sh.cell(r, c, true).fmt.bg = b[i][j]; }); return this; }
  setFontColor(v) { return this.fmt('fg', v); }
  setFontWeight(v) { return this.fmt('fw', v); }
  setFontSize(v) { return this.fmt('fs', v); }
  setHorizontalAlignment(v) { return this.fmt('ha', v); }
  setVerticalAlignment(v) { return this.fmt('va', v); }
  setWrapStrategy(v) { return this.fmt('wrap', v); }
  setVerticalText(v) { return this.fmt('vt', v); }
  setBorder() { return this; }
  merge() { this.sh.merges.push([this.r, this.c, this.nr, this.nc]); return this; }
  breakApart() { this.sh.merges = []; return this; }
  protect() { const sh = this.sh; const p = { d: '', warn: false, r: this.r, c: this.c, nr: this.nr, nc: this.nc, setDescription(x) { this.d = x; return this; }, getDescription() { return this.d; }, setWarningOnly(x) { this.warn = x; return this; }, remove() { sh.prot = sh.prot.filter(q => q !== p); } }; sh.prot.push(p); return p; }
  setDataValidation(v) { this.each((r, c) => { this.sh.validation[r + ',' + c] = v; }); return this; }
  clearDataValidations() { this.each((r, c) => { delete this.sh.validation[r + ',' + c]; }); return this; }
  insertCheckboxes() { this.each((r, c) => { this.sh.cell(r, c, true).v = false; }); return this; }
  getA1Notation() { return `R${this.r}C${this.c}`; }
}

class Spreadsheet {
  constructor() { this.sheets = []; this.nextId = 100; this.tz = 'Asia/Tokyo'; this.locale = 'en_US'; this.sel = null; this.toasts = []; const s = this.insertSheet('シート1'); this.active = s; }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  getSheets() { return this.sheets.slice(); }
  insertSheet(name, idx) {
    if (this.getSheetByName(name)) throw new Error('dup sheet ' + name);
    const s = new Sheet(this, name, this.nextId++);
    if (idx == null || idx > this.sheets.length) this.sheets.push(s); else this.sheets.splice(idx, 0, s);
    this.active = s;
    return s;
  }
  deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s); if (this.active === s) this.active = this.sheets[0]; }
  getActiveSheet() { return this.active; }
  getSpreadsheetTimeZone() { return this.tz; }
  getSpreadsheetLocale() { return this.locale; }
  setSpreadsheetLocale(l) { this.locale = l; }
  getActiveRangeList() { return this.sel ? { getRanges: () => this.sel } : null; }
  select(sheet, list) { this.active = sheet; this.sel = list.map(a => sheet.getRange(a)); }
  toast(m) { this.toasts.push(m); }
}

function makeEnv() {
  const ss = new Spreadsheet();
  const ui = {
    alerts: [], prompts: [],
    alert(...a) { this.alerts.push(a.length > 1 ? a[1] : a[0]); return 'OK'; },
    prompt() { return { getSelectedButton: () => 'OK', getResponseText: () => '' }; },
    ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL', YES_NO: 'YES_NO' }, Button: { OK: 'OK', YES: 'YES', CANCEL: 'CANCEL' },
    createMenu() { const m = { addItem: () => m, addSeparator: () => m, addSubMenu: () => m, addToUi: () => m }; return m; }
  };
  const SpreadsheetApp = {
    getActiveSpreadsheet: () => ss, getUi: () => ui, flush() {},
    newConditionalFormatRule: () => {
      const r = { kind: 'cf' };
      const b = {
        whenFormulaSatisfied(f) { r.formula = f; return b; }, setRanges(x) { r.ranges = x; return b; },
        setBackground(v) { r.bg = v; return b; }, setFontColor(v) { r.fg = v; return b; }, setBold(v) { r.bold = v; return b; },
        setItalic(v) { r.italic = v; return b; }, setStrikethrough(v) { r.strike = v; return b; }, setUnderline(v) { r.underline = v; return b; },
        build() { return r; }
      };
      return b;
    },
    newDataValidation: () => {
      const r = { kind: 'dv' };
      const b = {
        requireValueInRange(rg, show) { r.range = rg; r.show = show; return b; }, requireValueInList(l, show) { r.list = l; r.show = show; return b; },
        requireDate() { r.date = true; return b; }, setAllowInvalid(x) { r.allowInvalid = x; return b; }, build() { return r; }
      };
      return b;
    },
    ProtectionType: { RANGE: 'RANGE', SHEET: 'SHEET' }, WrapStrategy: { CLIP: 'CLIP', WRAP: 'WRAP', OVERFLOW: 'OVERFLOW' },
    BorderStyle: { SOLID_MEDIUM: 'SOLID_MEDIUM', SOLID: 'SOLID' }
  };
  const LockService = { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) };
  const Utilities = {
    formatDate(d, tz, fmt) {
      const t = new Date(d.getTime() + 9 * 3600000);
      return fmt.replace('yyyy', t.getUTCFullYear()).replace(/M+/, t.getUTCMonth() + 1).replace(/d+/, t.getUTCDate());
    }
  };
  return { ss, ui, SpreadsheetApp, LockService, Utilities };
}
module.exports = { makeEnv };
