# test/export.js の JSON から xlsx を作る（Google ドライブで変換して式を本物で確かめるため）
# 使い方: python3 test/to_xlsx.py export.json out.xlsx
import json, sys, datetime
from openpyxl import Workbook
from openpyxl.styles import PatternFill, Font, Alignment
from openpyxl.formatting.rule import FormulaRule
from openpyxl.utils import get_column_letter as L

src, dst = sys.argv[1], sys.argv[2]
raw = open(src, encoding='utf8').read()
# Excel のシート名には「/」が使えないので、変換のあいだだけ「-」に置き換える（読み込んだ後で戻す）
import re
names = sorted(set(re.findall(r'週 \d{1,2}/\d{1,2}〜', raw)))
for n in names: raw = raw.replace(n, n.replace('/', '-'))
data = json.loads(raw)
print('renamed', names)
wb = Workbook()
wb.remove(wb.active)
def hexc(c):
    c = c.lstrip('#')
    if len(c) == 3: c = ''.join(ch * 2 for ch in c)
    return 'FF' + c.upper()
for s in data['sheets']:
    ws = wb.create_sheet(s['name'])
    if s['hidden']: ws.sheet_state = 'hidden'
    for e in s['cells']:
        cell = ws.cell(row=e['r'], column=e['c'])
        fmt = e.get('fmt', {})
        if 'f' in e: cell.value = e['f']
        elif 'v' in e:
            v = e['v']
            if isinstance(v, str) and v.startswith('='): cell.value = v; cell.data_type = 's'
            else: cell.value = v
        if fmt.get('nf'):
            cell.number_format = fmt['nf']
        if fmt.get('bg'): cell.fill = PatternFill('solid', start_color=hexc(fmt['bg']), end_color=hexc(fmt['bg']))
        f = {}
        if fmt.get('fg'): f['color'] = hexc(fmt['fg'])
        if fmt.get('fw') == 'bold': f['bold'] = True
        if fmt.get('fs'): f['size'] = fmt['fs']
        if f: cell.font = Font(**f)
        a = {}
        if fmt.get('ha'): a['horizontal'] = {'center': 'center', 'left': 'left', 'right': 'right'}.get(fmt['ha'], None)
        if fmt.get('va'): a['vertical'] = {'middle': 'center', 'top': 'top', 'bottom': 'bottom'}.get(fmt['va'], None)
        if fmt.get('vt'): a['textRotation'] = 255
        if a: cell.alignment = Alignment(**a)
    for c, w in s['widths'].items(): ws.column_dimensions[L(int(c))].width = round(int(w) / 7.0, 1)
    for r, h in s['heights'].items(): ws.row_dimensions[int(r)].height = round(int(h) * 0.75, 1)
    for m in s['merges']:
        r, c, nr, nc = m
        ws.merge_cells(start_row=r, start_column=c, end_row=r + nr - 1, end_column=c + nc - 1)
    if s['frozenRows'] or s['frozenCols']:
        ws.freeze_panes = ws.cell(row=s['frozenRows'] + 1, column=s['frozenCols'] + 1)
    if s['hiddenCols']:
        c0, n = s['hiddenCols']
        for c in range(c0, c0 + n): ws.column_dimensions[L(c)].hidden = True
    for rule in s['cf']:
        kw = {}
        if rule.get('bg'): kw['fill'] = PatternFill(bgColor=hexc(rule['bg']), fill_type='solid')
        fk = {}
        if rule.get('fg'): fk['color'] = hexc(rule['fg'])
        if rule.get('bold'): fk['bold'] = True
        if rule.get('italic'): fk['italic'] = True
        if rule.get('strike'): fk['strike'] = True
        if fk: kw['font'] = Font(**fk)
        ws.conditional_formatting.add(' '.join(rule['ranges']), FormulaRule(formula=[rule['formula'][1:]], stopIfTrue=True, **kw))
wb.save(dst)
print('ok', dst)
