"""DadForm stdio MCP. One dedicated local workspace, no web or browser privileges."""
from __future__ import annotations
import json
import os
import re
import tempfile
import zipfile
from io import BytesIO
from pathlib import Path
from typing import Literal, Annotated
from PIL import Image
from pydantic import BaseModel, ConfigDict, StringConstraints, ValidationError, Field
from mcp.server.fastmcp import FastMCP

BASE = Path(__file__).resolve().parents[1]
ROOT = Path(os.environ['DADFORM_DIR']).resolve(strict=True)
SOURCE, DRAFT = ROOT / 'case.json', ROOT / 'draft.json'
ROLES = ['خواهان', 'خوانده', 'وکیل', 'نماینده قانونی', 'مطلع / گواه']
COMPLAINT_ROLES = ['شاکی','مشتکی‌عنه',*ROLES[2:]]
Section = Literal['formType','stage','province','county','court','people','claims','reasons','docs','body']
Key = Annotated[str, StringConstraints(pattern='^[-a-zA-Z0-9_]{1,70}$')]
REF = re.compile(r'\[\[([-a-zA-Z0-9_]{1,70})\]\]')
server = FastMCP('DadForm', log_level='ERROR')


class Strict(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)


class Party(Strict):
    id: Key | None = None
    role: Literal['خواهان','خوانده','شاکی','مشتکی‌عنه','وکیل','نماینده قانونی','مطلع / گواه']
    kind: Literal['person','org']
    name: str
    family: str
    nationalId: str
    details: str


class Claim(Strict):
    id: Key | None = None
    title: str
    detail: str
    amount: str
    property: str


class Reason(Strict):
    id: Key
    title: str
    detail: str
    on: bool


class Document(Strict):
    id: Key
    title: str
    date: str
    number: str
    files: list[Key]


class Case(Strict):
    version: Literal['dadform/1'] = Field(alias='schema')
    stage: Literal['بدوی','واخواهی','تجدیدنظر','فرجام‌خواهی','اعاده دادرسی','اعتراض شخص ثالث'] = 'بدوی'
    formType: Literal['دادخواست','شکواییه'] = 'دادخواست'
    province: str = ''
    county: str = ''
    court: str
    people: list[Party]
    claims: list[Claim]
    reasons: list[Reason]
    docs: list[Document]
    body: str


def validate(data):
    try:
        case = Case.model_validate(data)
    except ValidationError as exc:
        raise ValueError('Invalid fields: '+str([e['loc'] for e in exc.errors()][:10])) from None
    if any(len(group)>1000 for group in [case.people,case.claims,case.reasons,case.docs]):
        raise ValueError('Too many rows')
    if any('id' in row.model_fields_set and row.id is None for row in case.people+case.claims):
        raise ValueError('Omit missing IDs rather than using null')
    if sum(len(d.files) for d in case.docs)>120:
        raise ValueError('Too many images')
    if any(p.kind=='org' and p.family for p in case.people):
        raise ValueError('Use name only for an organization')
    ids = [x.id for x in case.people+case.claims+case.reasons+case.docs if x.id] + [f for d in case.docs for f in d.files]
    if len(ids)!=len(set(ids)):
        raise ValueError('Duplicate ID')
    complaint = case.formType == 'شکواییه'
    order = COMPLAINT_ROLES if complaint else ROLES
    if any(p.role not in order for p in case.people):
        raise ValueError('Check roles against formType')
    if complaint and (case.stage != 'بدوی' or any(c.amount or c.property for c in case.claims)):
        raise ValueError('Complaint: leave civil valuations empty and stage at default')
    case.people.sort(key=lambda p:order.index(p.role))
    return case.model_dump(by_alias=True, exclude_none=True)


def read_case(p):
    if p.is_symlink() or not p.is_file() or p.stat().st_size>4_000_000:
        raise ValueError('Expected regular case.json (or draft.json) in workspace')
    return validate(json.loads(p.read_text(encoding='utf-8-sig'))),str(p.stat().st_mtime_ns)


def read():
    return read_case(DRAFT if DRAFT.exists() else SOURCE)


def numbered_paths(d):
    rows=refs(d)
    return {key:f"numbered/{rows[a['id']]}-{i}.jpg"
            for a in d['docs'] for i,key in enumerate(a['files'],1)}


def source_paths():
    # Input numbers belong to the original case, not the reordered draft.
    original,_=read_case(SOURCE)
    paths=numbered_paths(original)
    if (ROOT/'numbered').exists():
        if (ROOT/'files').exists():
            raise ValueError('Mixed attachment layouts; use a fresh workspace')
        return paths
    return {key:f'files/{key}.jpg' for key in paths}


def jpg(key,paths):
    if key not in paths:
        raise ValueError('Unknown attachment ID: '+key)
    p=ROOT/paths[key]
    folder=p.parent
    if folder.is_symlink() or p.is_symlink() or not p.is_file() or not 0<p.stat().st_size<=500_000:
        raise ValueError('Missing or oversized JPG: '+key)
    b=p.read_bytes()
    with Image.open(BytesIO(b),formats=['JPEG']) as image:
        if image.width*image.height>45_000_000:
            raise ValueError('Image too large')
        image.load()
    return b


def refs(d):
    rows=[r for r in d['reasons'] if r['on']]+d['docs']
    return {r['id']:i for i,r in enumerate(rows,1)}


def audit(d):
    issues=[]
    roles = COMPLAINT_ROLES if d['formType']=='شکواییه' else ROLES
    for field in ['court','province','county','body']:
        if not d[field].strip(): issues.append('empty:'+field)
    if d['body']==json.loads((BASE/'blank.json').read_text(encoding='utf8'))['body']:
        issues.append('review:template_only')
    for role in roles[:2]:
        if not any(p['role']==role and p['name'].strip() for p in d['people']):issues.append('review:'+role)
    for i,p in enumerate(d['people']):
        if not p['name'].strip() or not p['nationalId'].strip():issues.append(f'review:people[{i}]')
        if p['kind']=='org' and p['role']=='وکیل':issues.append(f'confirm_role:people[{i}]')
    if not d['claims']:issues.append('empty:claims')
    for i,c in enumerate(d['claims']):
        if not c['title'].strip():issues.append(f'empty:claims[{i}].title')
        if d['formType']=='شکواییه' and not c['detail'].strip():issues.append(f'review:claims[{i}].detail')
    mapping=refs(d)
    for k in REF.findall(d['body']):
        if k not in mapping:issues.append('unresolved:'+k)
    paths=source_paths()
    for a in d['docs']:
        if not a['title'].strip():issues.append('empty:doc:'+a['id'])
        if not a['files']:issues.append('review:no_files:'+a['id'])
        for k in a['files']:
            try:jpg(k,paths)
            except (OSError, ValueError, Image.DecompressionBombError):issues.append('bad_file:'+k)
    return issues


@server.tool()
def inspect_case() -> dict:
    """Counts, revision, reference map and structural warnings. No legal assessment."""
    d,rev=read()
    return dict(revision=rev, counts={k:len(d[k]) for k in ['people','claims','reasons','docs','body']},refs=refs(d),issues=audit(d))


@server.tool()
def read_section(section:Section, operator:bool=False) -> dict:
    """Read ONE section. operator=true resolves references and hides inactive reasons. Never submit."""
    d,rev=read()
    value=d[section]
    if operator:
        mapping=refs(d)
        if section=='body':
            def replace(m):
                key=m[1]
                if key not in mapping:raise ValueError('Unresolved reference: '+key)
                return 'ردیف '+str(mapping[key]).translate(str.maketrans('0123456789','۰۱۲۳۴۵۶۷۸۹'))
            value=REF.sub(replace,value)
        if section in ('reasons','docs'):
            value=[dict(x,row=mapping[x['id']]) for x in value if x.get('on',True)]
        if section=='docs':
            paths=source_paths()
            for doc in value:
                doc['sourcePaths']=[paths.get(key) for key in doc['files']]
    return {'revision':rev, section:value}


@server.tool()
def update_draft(revision:str, changes:dict) -> dict:
    """Replace specified whole sections in draft.json only. Use current revision and raw section format."""
    d,rev=read()
    if revision!=rev:raise ValueError('Re-read current draft')
    if not changes or not changes.keys()<=d.keys()-{'schema'}:raise ValueError('Unknown section')
    d=validate(d|changes)
    raw=json.dumps(d,ensure_ascii=False,separators=(',',':')).encode()
    if len(raw)>4_000_000:raise ValueError('Too large')
    with tempfile.NamedTemporaryFile(dir=ROOT,delete=False) as f:
        f.write(raw)
    os.replace(f.name,DRAFT)
    return inspect_case()


@server.tool()
def package_draft(revision:str) -> dict:
    """Write a new local ZIP for import into DadForm. No upload or original overwrite."""
    d,rev=read()
    if rev!=revision:raise ValueError('Re-read current draft')
    paths=source_paths()
    output=numbered_paths(d)
    target=ROOT/f'dadform-{rev}.zip'
    with tempfile.NamedTemporaryFile(dir=ROOT,delete=False) as f:
        tmp=Path(f.name)
    try:
        with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_STORED) as z:
            z.writestr('case.json',json.dumps(d,ensure_ascii=False,separators=(',',':')))
            for key,name in output.items():z.writestr(name,jpg(key,paths))
        os.link(tmp,target)
    finally:
        tmp.unlink(missing_ok=True)
    return dict(file=target.name,images=len(output),issues=audit(d))


if __name__=='__main__':
    server.run(transport='stdio')
