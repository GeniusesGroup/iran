'use strict';
const $ = (id) => document.getElementById(id),
  fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
const box = $('text'),
  ref = $('ref'),
  roles = ['خواهان', 'خوانده', 'وکیل', 'نماینده قانونی', 'مطلع / گواه'],
  complaintRoles = ['شاکی', 'مشتکی‌عنه', ...roles.slice(2)];
const places = @@PLACES@@, offences = @@OFFENCES@@, scaffold = @@SCAFFOLD@@;
const criminal = d => d.formType === 'شکواییه';
const caseRoles = d => criminal(d) ? complaintRoles : roles;
const caption = () => criminal(data) ? data.formType : data.formType + ' ' + data.stage;
const courts = ['دادگاه عمومی حقوقی','دادگاه عمومی بخش','دادگاه صلح','دادگاه خانواده','دادگاه تجدیدنظر استان','دیوان عالی کشور','دیوان عدالت اداری','دادسرای عمومی و انقلاب','دادگاه کیفری یک','دادگاه کیفری دو','دادگاه انقلاب','دادگاه اطفال و نوجوانان','دادسرای نظامی','دادگاه نظامی یک','دادگاه نظامی دو'];
const template = document.documentElement.cloneNode(true);
for (const name of Object.keys(places)) $('province').add(new Option(name,name));
$('courts').replaceChildren(...courts.map(c => new Option(c,c)));
function locationList() {
  const items = Object.hasOwn(places,data.province) ? places[data.province] : [];
  $('counties').replaceChildren(...items.map(c => new Option(c,c)));
}
function headings() {
  const crime = criminal(data);
  document.title = 'دادفُرم | ' + caption();
  $('stageField').hidden = crime;
  $('stageNote').hidden = !crime && data.stage === 'بدوی';
  $('stageNote').textContent = crime ? 'تاریخ و محل وقوع، شرح رفتار و دلایل را بازبینی کنید. عنوان‌ها پیشنهادی‌اند.' : 'مرحله فقط عنوان را تغییر می‌دهد. سمت‌ها، مهلت و مرجع صالح را جداگانه بررسی کنید.';
  $('bodyLabel').textContent = box.ariaLabel = 'شرح ' + data.formType;
  $('claimLabel').textContent = crime ? 'موضوع‌های شکایت' : 'خواسته‌ها';
  $('moneyHint').hidden = crime;
  $('titleLabel').textContent = crime ? 'موضوع شکایت' : 'عنوان خواسته';
  $('detailLabel').textContent = crime ? 'شرح، زمان و محل وقوع' : 'توضیح خواسته';
  $('addClaim').textContent = crime ? '＋ افزودن موضوع' : '＋ افزودن خواسته';
  $('claimTable').classList.toggle('complaint',crime);
  titles();
}
const stages = [...$('stage').options].map((o) => o.value);
for (const id of ['snapshot', 'assets', 'history-data', 'case-data', 'state'])
  template.querySelector('#' + id).replaceChildren();
const state = JSON.parse($('state').textContent);
let data,
  assets = JSON.parse($('assets').textContent),
  view = state.view,
  dirty = false,
  busy = false,
  range,
  timer;
let numbers = new Map();
const uid = () => 'x' + crypto.randomUUID().replaceAll('-', '');
function el(tag, text, cls) {
  const x = document.createElement(tag);
  if (text != null) x.textContent = text;
  if (cls) x.className = cls;
  return x;
}
function btn(text, fn, label) {
  let b = el('button', text);
  b.onclick = fn;
  if (label) b.title = b.ariaLabel = label;
  return b;
}
function say(s, error = false, wait = 4500) {
  let x = $('status');
  clearTimeout(timer);
  x.hidden = false;
  x.className = error ? 'error' : '';
  x.textContent = s;
  if (wait) timer = setTimeout(() => (x.hidden = true), wait);
}
function changed() {
  dirty = true;
  $('draftStatus').textContent = 'تغییرات ذخیره‌نشده';
}
function saveBlob(name, content, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([content], { type })),
    a = el('a');
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function pick(accept, fn, multiple = false) {
  const x = el('input');
  x.type = 'file';
  x.accept = accept;
  x.multiple = multiple;
  x.onchange = async () => {
    if (x.files.length)
      try {
        await fn([...x.files]);
      } catch (e) {
        alert('خواندن فایل ممکن نشد: ' + e.message);
      }
  };
  x.click();
}
const json = (x) => JSON.stringify(x).replaceAll('<', '\\u003c');
function strings(o, fields) {
  if (!o || fields.some((k) => typeof o[k] !== 'string')) throw Error('مقدار متنی نامعتبر است.');
}
function validate(d) {
  const fail = () => {
      throw Error('ساختار JSON با dadform/1 سازگار نیست.');
    },
    ids = new Set();
  function id(k) {
    if (typeof k !== 'string' || !/^[-a-zA-Z0-9_]{1,70}$/.test(k) || ids.has(k)) fail();
    ids.add(k);
  }
  if (
    d?.schema !== 'dadform/1' ||
    !['people', 'claims', 'reasons', 'docs'].every((k) => Array.isArray(d[k]) && d[k].length <= 1000)
  )
    fail();
  function only(row, fields) {
    if (!row || Object.keys(row).some(k => !fields.includes(k))) fail();
  }
  only(d, ['schema','formType','stage','province','county','court','people','claims','reasons','docs','body']);
  for (const [key,v] of Object.entries({formType:'دادخواست',stage:'بدوی',province:'',county:''}))
    if (!Object.hasOwn(d,key)) d[key]=v;
  if (!['دادخواست','شکواییه'].includes(d.formType) || !stages.includes(d.stage)) fail();
  if (criminal(d) && d.stage !== 'بدوی') fail();
  strings(d, ['court', 'body','province','county']);
  for (const x of [...d.people, ...d.claims]) {
    if (!Object.hasOwn(x, 'id')) x.id = uid();
    id(x.id);
  }
  for (const p of d.people) {
    only(p, ['id','role','kind','name','family','nationalId','details']);
    strings(p, ['name', 'family', 'nationalId', 'details']);
    if (!caseRoles(d).includes(p.role) || !['person', 'org'].includes(p.kind)) fail();
    if (p.kind === 'org' && p.family) fail();
  }
  for (const c of d.claims) {
    only(c, ['id','title','detail','amount','property']);
    strings(c, ['title', 'detail', 'amount', 'property']);
    if (criminal(d) && (c.amount || c.property)) throw Error('ستون‌های تقویم دادخواست برای شکواییه باید خالی باشند.');
  }
  for (const r of d.reasons) {
    only(r, ['id','title','detail','on']);
    strings(r, ['title', 'detail']);
    id(r.id);
    if (typeof r.on !== 'boolean') fail();
  }
  for (const a of d.docs) {
    only(a, ['id','title','number','date','files']);
    strings(a, ['title', 'number', 'date']);
    id(a.id);
    if (!Array.isArray(a.files)) fail();
    a.files.forEach(id);
  }
  if (d.docs.flatMap(a => a.files).length > MAX_PAGES) fail();
  return d;
}
const person = (role, kind) => ({ id: uid(), role, kind, name: '', family: '', nationalId: '', details: '' });
function resize(t) {
  t.style.height = 'auto';
  t.style.height = Math.max(42, t.scrollHeight) + 'px';
}
function field(row, o, k, label, area = false, span = 1) {
  const c = row.insertCell();
  c.colSpan = span;
  const x = el(area ? 'textarea' : 'input');
  x.setAttribute('aria-label', label);
  x.autocomplete = 'off';
  if (area) x.rows = 1;
  x.value = o[k];
  if (k === 'name' || k === 'family') x.ondblclick = () => x.select();
  c.append(x);
  x.oninput = () => {
    o[k] = x.value;
    changed();
    if (area) resize(x);
    if (k === 'title' && o.files) update();
  };
  return x;
}
function remove(r, list, o) {
  const c = r.insertCell();
  c.className = 'act';
  c.append(
    btn(
      '×',
      () => {
        if (busy) return;
        if (!confirm('این ردیف' + (o.files?.length ? ' و پیوست‌های آن' : '') + ' حذف شود؟')) return;
        for (const id of o.files || []) releaseImage(id);
        list.splice(list.indexOf(o), 1);
        changed();
        render();
      },
      'حذف ردیف',
    ),
  );
}
function row(id, n) {
  let r = $(id).insertRow();
  r.insertCell().textContent = fa(n);
  return r;
}
function render() {
  for (let id of ['people', 'claims', 'reasons', 'docs']) $(id).replaceChildren();
  const order = caseRoles(data);
  data.people.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  let last, n;
  for (const p of data.people) {
    const group = last !== p.role;
    if (group) n = 0;
    const r = row('people', ++n),
      org = p.kind === 'org';
    if (last && group) r.className = 'group';
    last = p.role;
    const c = r.insertCell();
    c.className = 'role';
    c.append(p.role, el('small', org ? 'حقوقی' : 'حقیقی'),
      btn('ثبت در دفتر', () => editContact(p), 'ثبت یک کپی در دفتر اشخاص و سازمان‌ها'));
    const name = field(r, p, 'name', org ? 'نام شخص حقوقی' : 'نام', true, org ? 2 : 1);
    if (org) name.placeholder = 'نام شرکت یا مؤسسه';
    else field(r, p, 'family', 'نام خانوادگی', true);
    const id = field(r, p, 'nationalId', org ? 'شناسه ملی' : 'کد ملی');
    id.inputMode = 'numeric';
    id.dir = 'ltr';
    field(r, p, 'details', 'مشخصات', true);
    remove(r, data.people, p);
  }
  $('peopleCount').textContent = fa(data.people.length) + ' ردیف';
  data.claims.forEach((c, i) => {
    let r = row('claims', i + 1),
      x = field(r, c, 'title', $('titleLabel').textContent);
    x.setAttribute('list', 'titles');
    x.placeholder = 'انتخاب یا تایپ عنوان';
    field(r, c, 'detail', $('detailLabel').textContent, true);
    field(r, c, 'amount', 'مقوّم به');
    field(r, c, 'property', 'ارزش منطقه‌ای ملک');
    remove(r, data.claims, c);
  });
  for (const a of data.reasons) {
    let r = row('reasons', ''),
      l = el('label'),
      x = el('input');
    x.type = 'checkbox';
    x.checked = a.on;
    l.append(x, a.title);
    r.insertCell().append(l);
    let y = field(r, a, 'detail', 'توضیح ' + a.title, true);
    y.disabled = !a.on;
    r.classList.toggle('off', !a.on);
    x.onchange = () => {
      a.on = x.checked;
      y.disabled = !x.checked;
      r.classList.toggle('off', !a.on);
      changed();
      update();
    };
  }
  for (const a of data.docs) {
    let r = row('docs', '');
    field(r, a, 'title', 'عنوان مدرک', true);
    field(r, a, 'number', 'شماره مدرک');
    field(r, a, 'date', 'تاریخ مدرک').dir = 'ltr';
    r.insertCell(); // Filled after update assigns the visible evidence row number.
    remove(r, data.docs, a);
  }
  update();
  document.querySelectorAll('td textarea').forEach(resize);
}
function update() {
  numbers.clear();
  ref.replaceChildren(new Option('درج ارجاع به دلیل یا مدرک', ''));
  for (let key of ['reasons', 'docs'])
    data[key].forEach((a, i) => {
      const c = $(key).rows[i].cells[0];
      if (a.on === false) {
        c.textContent = '';
        return;
      }
      const n = numbers.size + 1;
      numbers.set(a.id, n);
      c.textContent = fa(n);
      if (key === 'docs') {
        const files = $(key).rows[i].cells[4];
        if (files.dataset.row !== String(n)) {
          files.dataset.row = n;
          files.replaceChildren();
          fileCell(files, a);
        }
      }
      ref.add(new Option('ردیف ' + fa(n) + ' ـ ' + (a.title || 'مدرک').slice(0, 65), a.id));
    });
  $('allReasons').textContent = data.reasons.every((a) => a.on)
    ? 'لغو انتخاب همهٔ دلایل'
    : 'انتخاب همهٔ دلایل';
  $('evCount').textContent = fa(data.reasons.filter((a) => a.on).length) + ' دلیل فعال';
  let files = data.docs.flatMap((a) => a.files);
  $('fileCount').textContent = fa(files.filter((k) => Object.hasOwn(assets, k)).length) + ' فایل JPG';
  $('zip').disabled = !files.length;
  renumber();
}
function personMenu() {
  $('kinds').replaceChildren();
  for (let role of caseRoles(data)) {
  let line = el('div');
  line.append(el('strong', role));
  for (const kind of ['person', 'org'])
    line.append(
      btn(
        kind === 'org' ? '＋ حقوقی' : '＋ حقیقی',
        () => {
          const p = person(role, kind);
          data.people.push(p);
          $('personDialog').close();
          changed();
          render();
          $('people').rows[data.people.indexOf(p)].querySelector('textarea').focus();
        },
        role + ' ' + (kind === 'org' ? 'حقوقی' : 'حقیقی'),
      ),
    );
  $('kinds').append(line);
  }
}
$('addPerson').onclick = () => {personMenu(); $('personDialog').showModal();};
$('addClaim').onclick = () => {
  data.claims.push({ id: uid(), title: '', detail: '', amount: '', property: '' });
  changed();
  render();
  $('claims').lastChild.querySelector('input').focus();
};
$('addDoc').onclick = () => {
  data.docs.push({ id: uid(), title: '', number: '', date: '', files: [] });
  changed();
  render();
  $('docs').lastChild.querySelector('textarea').focus();
};
$('allReasons').onclick = () => {
  let on = !data.reasons.every((a) => a.on);
  for (let a of data.reasons) a.on = on;
  changed();
  render();
};
$('stage').onchange = () => {
  data.stage = $('stage').value;
  headings();
  changed();
};
$('formType').onchange = () => {
  const next = $('formType').value;
  if (next === data.formType) return;
  if (data.claims.some(c => c.amount || c.property)) {
    $('formType').value = data.formType;
    return alert('برای جلوگیری از پنهان شدن مبالغ، ابتدا یک نسخه ذخیره و ستون‌های تقویم دادخواست را خالی کنید.');
  }
  const populated = data.people.some(p => p.name || p.family || p.nationalId || p.details) || data.claims.some(c => c.title || c.detail) || data.court || templateText() !== scaffold || data.stage !== 'بدوی';
  if (populated && !confirm('سمت‌های اصلی به ترتیب جدول تبدیل می‌شوند. مرحله به بدوی برمی‌گردد؛ مرجع، عناوین و متن حفظ می‌شوند و نیاز به بازبینی دارند. ادامه می‌دهید؟')) {
    $('formType').value = data.formType;
    return;
  }
  const old = caseRoles(data);
  data.formType = next;
  for (const p of data.people) p.role = caseRoles(data)[old.indexOf(p.role)];
  data.stage = $('stage').value = 'بدوی';
  headings(); render(); changed();
};
$('province').onchange = () => {
  if ($('province').value === data.province) return;
  if (data.county && !confirm('با تغییر استان، حوزهٔ فعلی پاک شود؟')) {
    $('province').value = data.province;
    return;
  }
  data.province = $('province').value;
  data.county = $('county').value = '';
  locationList(); changed();
};
$('county').oninput = () => {data.county = $('county').value; changed();};
$('court').oninput = () => {
  data.court = $('court').value;
  changed();
};
window.addEventListener('resize', () => document.querySelectorAll('td textarea').forEach(resize));
window.onbeforeunload = (e) => {
  if (dirty || busy || bookDirty) {
    e.preventDefault();
    e.returnValue = '';
  }
};
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();
$('info').onclick = () => $('help').showModal();
