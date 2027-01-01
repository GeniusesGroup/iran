from pathlib import Path
import json, os, gzip, html, base64
ROOT=Path(__file__).resolve().parent
SRC=ROOT/'src'
MOD=Path(os.environ.get('DAD_MODULES', ROOT/'node_modules'))
def read(p):return p.read_text(encoding='utf8')
def encode(x):return base64.b64encode(x).decode('ascii')
def packed(name):return encode(gzip.compress((MOD/'pdfjs-dist/build'/name).read_bytes(),mtime=0))
def font(weight):return encode((MOD/f'@fontsource/vazirmatn/files/vazirmatn-arabic-{weight}-normal.woff2').read_bytes())
def dump(x):return json.dumps(x,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
case=json.loads(read(ROOT/'blank.json'))
def catalog(name):
    titles=json.loads(read(ROOT/name))
    assert len(titles)==len(set(titles)) and all(t.strip()==t and t for t in titles)
    return titles
geo=MOD/'iran-cities/json'
provinces={p['id']:p['name'].replace(' وبختیاری',' و بختیاری').replace(' وبلوچستان',' و بلوچستان').replace(' وبویراحمد',' و بویراحمد') for p in json.loads(read(geo/'province.json'))}
places={name:[] for name in provinces.values()}
fix={'حاجی اباد':'حاجی‌آباد','قایم شهر':'قائم‌شهر','بو یین و میاندشت':'بوئین و میاندشت','آران وبیدگل':'آران و بیدگل','شاهین شهرومیمه':'شاهین‌شهر و میمه','تیران وکرون':'تیران و کرون'}
for c in json.loads(read(geo/'county.json')):
    places[provinces[c['province_id']]].append(fix.get(c['name'],c['name']))
assert len(places)==31 and all(places.values())
def licenses():
    pdf=read(MOD/'pdfjs-dist/LICENSE')
    font_license=read(MOD/'@fontsource/vazirmatn/LICENSE')
    mit=read(MOD/'fflate/LICENSE')
    assert mit.startswith('MIT License')
    return html.escape('\n\n'.join(['PDF.js\n'+pdf, 'Vazirmatn\n'+font_license,
        'iran-cities — Copyright (c) Patrick Der Avakian\nfflate — '+mit]))
state=dict(view=False,titles=catalog('claims.json'))
values=dict(PLACES=dump(places),OFFENCES=dump(catalog('offences.json')),SCAFFOLD=dump(case['body']),CASE=dump(case),STATE=dump(state),CSS=read(SRC/'style.css'),REG=font(400),BOLD=font(700),
 BLANK=dump(case),LICENSES=licenses(),
 PDF=packed('pdf.min.mjs'),WORKER=packed('pdf.worker.min.mjs'),ZIP=read(MOD/'fflate/umd/index.js'),
 JS='\n'.join(read(SRC/f'{k}.js') for k in ['form','editor','files','history','menus','../../shared/directory','io','pages']))
s=read(SRC/'template.html')
for k in ['JS']+[k for k in values if k!='JS']:
 assert '@@'+k+'@@' in s, k
 s=s.replace('@@'+k+'@@',values[k])
(ROOT/'Petition-Form.html').write_text(s,encoding='utf8')
