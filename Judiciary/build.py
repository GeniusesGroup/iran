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
state=dict(view=False,repo='GeniusesGroup/iran',titles=json.loads(read(ROOT/'claims.json')))
values=dict(CASE=dump(case),STATE=dump(state),CSS=read(SRC/'style.css'),REG=font(400),BOLD=font(700),
 LICENSES=html.escape('\n\n'.join(m+'\n'+read(MOD/m/'LICENSE') for m in ['pdfjs-dist','fflate','@fontsource/vazirmatn'])),
 PDF=packed('pdf.min.mjs'),WORKER=packed('pdf.worker.min.mjs'),ZIP=read(MOD/'fflate/umd/index.js'),
 JS='\n'.join(read(SRC/f'{k}.js') for k in ['form','editor','files','history','io']))
s=read(SRC/'template.html')
for k,v in values.items():
 assert '@@'+k+'@@' in s
 s=s.replace('@@'+k+'@@',v)
(ROOT/'Petition-Form.html').write_text(s,encoding='utf8')
