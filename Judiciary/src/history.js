// The last entry is the working head. Parent IDs, never wall clock order, define ancestry.
let versions = JSON.parse($('history-data').textContent);
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const keysOf = d => d.docs.flatMap(doc => doc.files);
function collectImages(cases, pool) {
  const used = Object.create(null);
  for (const d of cases) for (const k of keysOf(d))
    if (Object.hasOwn(pool,k)) used[k] = pool[k];
  return used;
}
function releaseImage(id) {
  if (!versions.some(v => keysOf(v.data).includes(id))) delete assets[id];
}
function currentRich() {
  const rich = el('div');
  rich.append(safeRich(box));
  // Display row numbers are derived, not edits to the pleading.
  for (const t of rich.querySelectorAll('.tag')) t.textContent = '';
  return rich.innerHTML;
}
function clock() {
  const now = new Date();
  return { at: now.toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', offset: -now.getTimezoneOffset() };
}
function when(v) {
  const pad = n => String(n).padStart(2,'0'), mins = Math.abs(v.offset);
  const local = new Date(Date.parse(v.at) + v.offset * 60000).toISOString().slice(0,19).replace('T',' ');
  return `${local} · ${v.zone} (UTC${v.offset < 0 ? '-' : '+'}${pad(Math.floor(mins/60))}:${pad(mins%60)})`;
}
function record(author, note, parents, d = caseData(), rich = currentRich()) {
  return {id:uid(), parents:[...new Set(parents)], ...clock(), author:author.trim(), note:note.trim(), data:structuredClone(validate(d)), rich};
}
function working(author = '', note = '', force = false) {
  const last = versions.at(-1), d = caseData(), rich = currentRich();
  if (!force && last && equal(last.data,d) && last.rich === rich) return versions.slice();
  return [...versions, record(author, note || 'ذخیرهٔ فرم', last ? [last.id] : [], d, rich)];
}
function saveRevision(force = false) {
  if (busy) return;
  try {
    versions = working(force ? $('author').value : '',force ? $('note').value : '',force);
    $('revision').close();
    downloadHTML();
  } catch (e) { alert(e.message); }
}
function label(v, list) {
  return 'نسخهٔ ' + fa(list.indexOf(v)+1) + ' · ' + (v.author || 'بدون نام') + ' · ' + (v.note || v.id.slice(1,9));
}
function drawLog() {
  const log = $('log');
  log.replaceChildren();
  if (!versions.length) log.append(el('p','برای شروع کار مشترک، یک نسخه ذخیره کنید و همان HTML را به همکار بدهید.'));
  const index = new Map(versions.map((v,i) => [v.id,fa(i+1)]));
  for (const v of versions.slice().reverse()) {
    const line = el('div',null,'entry'), info = el('div'), stamp = el('time',when(v));
    stamp.dir = 'ltr'; stamp.dateTime = stamp.title = v.at;
    info.append(el('strong',(v === versions.at(-1) ? 'آخرین · ' : '') + label(v,versions)),
      el('small',(v.parents.length ? 'بر پایهٔ نسخهٔ ' + v.parents.map(k => index.get(k)).join(' و ') : 'آغاز شاخه') + ' · ' + v.id.slice(1,9)));
    line.append(info,stamp,btn('مقایسه با جاری',()=>openReview(v.id)));
    log.append(line);
  }
}
$('saveVersion').onclick = $('newRevision').onclick = () => {
  $('settings').close(); $('note').value = '';
  $('timePreview').textContent = when(clock()); $('revision').showModal();
};
$('commitVersion').onclick = () => saveRevision(true);
$('cleanCopy').onclick = () => { $('settings').close(); downloadHTML(true); };

// Extract only known, escaped JSON blocks. Never navigate to, inject or execute the other HTML.
async function readBranch(file, opening = false) {
  if (file.size > 150000000) throw Error('حد خواندن فایل همکار ۱۵۰ مگابایت است.');
  const raw = await file.text();
  function block(id, optional = false) {
    const start = '<script id="' + id + '" type="application/json">', at = raw.indexOf(start);
    if (at < 0 && optional) return [];
    const end = raw.indexOf('</scr'+'ipt>',at+start.length);
    if (at < 0 || end < 0 || raw.indexOf(start,at+1) !== -1) throw Error('HTML ذخیره‌شدهٔ دادفُرم را انتخاب کنید.');
    return JSON.parse(raw.slice(at+start.length, end));
  }
  const list = block('history-data',true), pool = block('assets'), d = validate(block('case-data'));
  const invalid = () => { throw Error('ساختار نسخه‌ها یا پیوست‌های همکار معتبر نیست.'); };
  if (!Array.isArray(list) || list.length > 2000 || !pool || typeof pool !== 'object' || Array.isArray(pool)) invalid();
  const priorHistory = list.length > 0;
  const settings = block('state');
  if (!list.length) list.push(record('', 'ورود فایل بدون سابقه', [], d, settings.rich || ''));
  const seen = new Set();
  for (const v of list) {
    strings(v,['id','author','note','at','zone','rich']);
    if (!/^x[a-f0-9]{32}$/.test(v.id) || seen.has(v.id) || !Array.isArray(v.parents) ||
        v.parents.length > 3 || !v.parents.every(k => seen.has(k)) || !Number.isInteger(v.offset) ||
        Math.abs(v.offset) > 840 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v.at) ||
        !Number.isFinite(Date.parse(v.at)) || !/^[A-Za-z0-9_+./:-]{1,90}$/.test(v.zone) ||
        v.author.length > 80 || v.note.length > 180) invalid();
    validate(v.data); seen.add(v.id);
  }
  if (!equal(d,list.at(-1).data)) invalid();
  const images = collectImages(list.map(v => v.data),pool);
  for (const [id,img] of Object.entries(images)) {
    if (typeof img !== 'string' || img.length > 666668 || !img.startsWith('/9') || !/^[A-Za-z0-9+/]+=*$/.test(img)) invalid();
    if (!opening && Object.hasOwn(assets,id)) {
      if (assets[id] !== img) throw Error('شناسهٔ تصویر مشترک با محتوای متفاوت؛ ادغام متوقف شد.');
      continue;
    }
    const bytes = decode(img);
    if (bytes.length > LIMIT || bytes[0] !== 255 || bytes[1] !== 216) invalid();
    const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/jpeg'})); bitmap.close();
  }
  return {list,images,priorHistory,settings};
}
function union(local, other) {
  const byId = new Map(local.map(v => [v.id,v]));
  for (const v of other) {
    if (byId.has(v.id) && !equal(byId.get(v.id),v)) throw Error('محتوای دو نسخه با شناسهٔ یکسان متفاوت است.');
    byId.set(v.id,v);
  }
  return [...byId.values()];
}
function commonBase(list,a,b) {
  function ancestors(v) {
    const ids = new Set([v.id]);
    for (let i = list.length-1;i>=0;i--) if (ids.has(list[i].id))
      for (const k of list[i].parents) ids.add(k);
    return ids;
  }
  const left = ancestors(a), right = ancestors(b), shared = list.filter(v => left.has(v.id) && right.has(v.id));
  if (!shared.length) return null;
  // In a criss-cross merge there can be multiple incomparable bases. Ask instead of guessing.
  const last = shared.at(-1), under = ancestors(last);
  return shared.every(v => under.has(v.id)) ? last : null;
}
const fields = {formType:'نوع درخواست',province:'استان',county:'حوزهٔ قضایی',stage:'مرحلهٔ دادخواست',court:'دادگاه',body:'شرح و قالب‌بندی',people:'اشخاص',claims:'خواسته‌ها',reasons:'دلایل',docs:'مدارک',role:'سمت',kind:'نوع شخص',name:'نام',family:'نام خانوادگی',nationalId:'شناسه ملی',details:'مشخصات',title:'عنوان',detail:'توضیح',amount:'مبلغ',property:'ارزش منطقه‌ای',on:'فعال',number:'شماره',date:'تاریخ',files:'صفحه‌های پیوست'};
const groups = ['people','claims','reasons','docs'];
const content = v => v && ({body:v.data.body,rich:v.rich});
// Each change owns one setter. Adding/removing a row is atomic; shared IDs allow field-level merges.
function compare(a,b,base) {
  const items = [], result = structuredClone(a.data);
  let rich = a.rich;
  function diff(key,title,x,y,old,set) {
    if (equal(x,y)) return;
    const suggested = !base ? '' : equal(x,old) ? 'B' : equal(y,old) ? 'A' : '';
    items.push({key,title,x,y,old,suggested,set});
  }
  if (a.data.formType !== b.data.formType) {
    diff('case','نوع درخواست متفاوت است؛ یک پروندهٔ کامل انتخاب کنید',a.data,b.data,undefined,()=>{});
    return {items, resolve() {
      const side = items[0].select.value === 'A' ? a : b;
      return {data:validate(structuredClone(side.data)),rich:side.rich};
    }};
  }
  const location = v => v && ({province:v.data.province,county:v.data.county});
  diff('location','استان و حوزهٔ قضایی',location(a),location(b),location(base),v=>Object.assign(result,v));
  for (const k of ['stage','court']) diff(k,fields[k],a.data[k],b.data[k],base?.data[k],v => result[k] = v);
  diff('body',fields.body,content(a),content(b),content(base),v => { result.body=v.body; rich=v.rich; });
  for (const group of groups) {
    const left=a.data[group], right=b.data[group], original=base?.data[group] || [];
    const map = rows => new Map(rows.map(r => [r.id,r]));
    const A=map(left),B=map(right),O=map(original);
    const projection=(list,m)=>list.filter(r=>m.has(r.id)).map(r=>r.id);
    if (!base || !equal(projection(left,B),projection(right,A))) {
      diff(group,fields[group],left,right,original,v => result[group]=v); continue;
    }
    const rows = [];
    // Preserve each side's insertion points relative to surviving shared rows.
    const sequence = [...A.keys()];
    let cursor=0;
    for (const id of B.keys()) {
      if (A.has(id)) cursor=sequence.indexOf(id)+1;
      else sequence.splice(cursor++,0,id);
    }
    result[group]=rows;
    for (const id of sequence) {
      const x=A.get(id),y=B.get(id),old=O.get(id),r=x||y;
      const title = fields[group]+' · '+(r.title || [r.role,r.name,r.family].filter(Boolean).join(' ') || id).slice(0,65)+' ('+id.slice(0,8)+')';
      const i=rows.push(structuredClone(x))-1;
      if (!x || !y || !old || x.kind!==y.kind || x.role!==y.role) {
        diff('row',title,x,y,old,v=>rows[i]=v); continue;
      }
      for (const k of Object.keys(x)) if (k !== 'id')
        diff(k,title+' / '+(fields[k] || k),x[k],y[k],old[k],v=>rows[i][k]=v);
    }
  }
  return {items, resolve() {
    for (const item of items) {
      if (!item.select.value) throw Error('همهٔ تعارض‌ها را تعیین کنید.');
      item.set(item.select.value==='A'?item.x:item.y);
    }
    const d=structuredClone(result);
    for (const g of groups) d[g]=d[g].filter(Boolean);
    const order=caseRoles(d);
    d.people.sort((p,q)=>order.indexOf(p.role)-order.indexOf(q.role));
    return {data:validate(d),rich};
  }};
}
function showValue(key,v) {
  if (v===undefined) return '— ردیف وجود ندارد —';
  if (key==='case') return JSON.stringify(v,null,2);
  if (key==='location') return [v.province,v.county].filter(Boolean).join(' · ') || '— خالی —';
  if (key==='body') return v.body;
  if (key==='files') return v.length ? v.join('، ') : 'بدون فایل';
  if (Array.isArray(v)) return v.map(r=>showValue('row',r)).join('\n\n') || 'بدون ردیف';
  if (key==='row') return Object.entries(v).filter(([,s])=>s!=='').map(([k,s])=>(fields[k]||k)+': '+showValue(k,s)).join('\n');
  if (key==='kind') return v==='org'?'حقوقی':'حقیقی';
  if (typeof v==='boolean') return v?'بله':'خیر';
  return v || '— خالی —';
}
function highlight(node,s,t) {
  let start=0,end=0;
  while(start<s.length && s[start]===t[start]) start++;
  while(end<Math.min(s.length,t.length)-start && s[s.length-1-end]===t[t.length-1-end]) end++;
  node.append(s.slice(0,start),el('mark',s.slice(start,s.length-end)),s.slice(s.length-end));
}
let review;
function openReview(id) {
  if (busy) return;
  try {
    const local=working('','پیش‌نویس پیش از ادغام');
    review={local,list:local,images:assets};
    $('settings').close(); $('mergeNote').value=''; $('mergeAuthor').value='';
    $('sourceFile').textContent='برای مقایسه با شاخهٔ دیگر، HTML همکار را انتخاب کنید.';
    selectVersions(local.at(-1).id, id || local.at(-2)?.id || local.at(-1).id);
    $('review').showModal(); $('review').scrollTop=0;
  } catch(e) {alert(e.message);}
}
function selectVersions(left,right) {
  const {list}=review;
  for(const key of ['leftRev','rightRev']) {
    $(key).replaceChildren(...list.map(v=>new Option(label(v,list)+' · '+when(v),v.id)));
    $(key).value=key==='leftRev'?left:right;
  }
  renderDiff();
}
function refreshChoices() {
  const {items}=review.plan;
  let n=0;
  for(const item of items) {
    if(!item.select.value) n++;
    item.boxes.forEach((box,i)=>box.classList.toggle('chosen',item.select.value===(i?'B':'A')));
  }
  $('pending').textContent=fa(items.length)+' تفاوت · '+fa(n)+' تصمیم باقی‌مانده';
  $('applyMerge').disabled=!!n || review.a.id===review.b.id || (review.external && [review.a,review.b].every(v=>review.local.some(l=>l.id===v.id)));
}
function renderDiff() {
  const {list,images}=review, find=k=>list.find(v=>v.id===$(k).value);
  const a=find('leftRev'), b=find('rightRev'), base=commonBase(list,a,b);
  const plan=compare(a,b,base);
  Object.assign(review,{a,b,base,plan});
  $('baseInfo').textContent=a===b?'دو نسخهٔ متفاوت یا فایل دیگری انتخاب کنید.':base ? 'مبنای مشترک: '+label(base,list)+' — تغییر یک‌طرفه پیشنهاد می‌شود؛ موارد هم‌زمان را خودتان انتخاب کنید.' : 'مبنای مشترک یکتا پیدا نشد. هر بخش متفاوت را دستی تعیین کنید. نوع پرونده و اشخاص را تطبیق دهید.';
  const panel=$('changes');panel.replaceChildren();
  if(!plan.items.length) panel.append(el('p','محتوای دو نسخه یکسان است.'));
  for (const item of plan.items) {
    const {key,title,x,y,old,suggested}=item, row=el('div',null,'change'), sides=el('div',null,'sides');
    const choice=el('select'); choice.ariaLabel=title;
    choice.append(new Option('نیاز به انتخاب',''),new Option('از الف','A'),new Option('از ب','B'));
    choice.value=suggested; choice.onchange=refreshChoices;
    item.select=choice;item.boxes=[];
    row.append(el('strong',title),choice);
    if(base && !suggested) {
      const more=el('details');more.append(el('summary','مشاهدهٔ مقدار پایه'),el('div',showValue(key,old),'value'));row.append(more);
    }
    for (const [i,val] of [x,y].entries()) {
      const box=el('div',null,'value'), text=showValue(key,val), other=showValue(key,i?x:y);
      box.append(el('b',i?'ب · ':'الف · '));highlight(box,text,other);
      if(key==='body' && x.rich!==y.rich) {
        const fmt=el('details');fmt.append(el('summary','نمایش قالب HTML به صورت متن'),el('pre',val.rich));box.append(fmt);
      }
      const files=key==='files'?val:key==='row'?val?.files:key==='docs'?val.flatMap(r=>r.files):[];
      for(const id of files||[]) if(Object.hasOwn(images,id)) {
        const img=el('img');img.loading='lazy';img.alt=id;img.src='data:image/jpeg;base64,'+images[id];box.append(img);
      }
      item.boxes.push(box);sides.append(box);
    }
    row.append(sides);panel.append(row);
  }
  refreshChoices();
}
$('leftRev').onchange=$('rightRev').onchange=renderDiff;
for(const [key,value] of [['takeA','A'],['takeB','B'],['resetChoices','']]) $(key).onclick=()=>{
  for(const item of review.plan.items) item.select.value=value || item.suggested;
  refreshChoices();
};
$('diff').onclick=$('openDiff').onclick=()=>openReview();
$('merge').onclick=$('openMerge').onclick=()=>{openReview();if(review) $('chooseBranch').click();};
$('chooseBranch').onclick=()=>pick('.html,.htm',async ([f])=>{
  const session=review;
  if(!session) return;
  const {list:other,images}=await readBranch(f);
  if(review!==session) return;
  const list=union(review.local,other);
  review.list=list;review.images=Object.assign(Object.create(null),assets,images);
  review.external=list.length>review.local.length;
  $('sourceFile').textContent=f.name+' · '+fa(list.length-review.local.length)+' نسخهٔ تازه (هنوز ثبت نشده)';
  selectVersions(review.local.at(-1).id,other.at(-1).id);
});
$('cancelReview').onclick=()=>$('review').close();
$('review').onclose=()=>{review=null;$('changes').replaceChildren();};
$('applyMerge').onclick=()=>{
  if(!review || $('applyMerge').disabled) return;
  try {
    const {list,local,images,plan,a,b,base}=review;
    const {data:d,rich}=plan.resolve();
    const refs=new Set([...d.reasons.filter(r=>r.on),...d.docs].map(r=>r.id));
    const broken=[...d.body.matchAll(/\[\[([-\w]{1,70})\]\]/g)].some(m=>!refs.has(m[1]));
    if ((broken || keysOf(d).some(k=>!Object.hasOwn(images,k))) && !confirm('نتیجه دارای ارجاع یا تصویر ناقص است. پیش‌نویس برای اصلاح نگهداری شود؟')) return;
    if (!base && !confirm('نسخهٔ پایهٔ مشترک یکتا وجود ندارد. مطمئنید سوابق هر دو مربوط به یک پرونده است؟')) return;
    const parents=[a.id,b.id,local.at(-1).id];
    const head=record($('mergeAuthor').value,$('mergeNote').value.trim() || 'نتیجهٔ مقایسه و ادغام',parents,d,rich);
    const before=structuredClone(caseData()), prevRich=currentRich(), pool=assets;
    try {
      assets=images; load(d,rich);
      // Use only the rebuilt markup in the new revision.
      head.rich=currentRich(); head.data=structuredClone(caseData());
    } catch(err) {assets=pool;load(before,prevRich);throw err;}
    versions=[...list,head];changed();$('review').close();drawLog();downloadHTML();
  } catch(e) {alert('نتیجه را بازبینی کنید: '+e.message);}
};

const related = [
  ['yoyodolo855/iran-legal-toolkit','راهنمای تنظیم دادخواست، شکواییه، لایحه و قرارداد با هوش مصنوعی'],
  ['Dariuosh73/dastyarvakil','مدیریت پرونده‌ها و جلسات وکیل به زبان فارسی'],
  ['Chistara/chistara-mcp','دسترسی عامل به قوانین ایران، آرا و نظریات مشورتی'],
  ['sepehr071/qavanin-mcp','جست‌وجوی غیررسمی و خواندن قوانین و مقررات از qavanin.ir'],
  ['sepehr071/rrk-mcp','خواندن اطلاعات روزنامهٔ رسمی ایران با MCP غیررسمی'],
  ['SuffolkLITLab/docassemble-AssemblyLine','ساخت فرم‌های تعاملی قضایی و تولید سند از پاسخ‌ها'],
  ['microsoft/playwright-mcp','کنترل مرورگر با عامل؛ در دادفُرم فعال یا متصل نیست.']
];
for(const [repoName,desc] of related){
  const row=el('div'), link=el('a',repoName);link.href='https://github.com/'+repoName;
  link.dir='ltr';link.rel='noopener noreferrer';link.target='_blank';row.append(link,el('small',desc));$('projectList').append(row);
}
// Related projects appear in a settings tab.
