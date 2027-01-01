'use strict';
const $ = (id) => document.getElementById(id),
  fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
const box = $('text'),
  ref = $('ref'),
  roles = ['خواهان', 'خوانده', 'وکیل', 'نماینده قانونی', 'مطلع / گواه'];
const template = document.documentElement.cloneNode(true);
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
  only(d, ['schema','stage','court','people','claims','reasons','docs','body']);
  if (!Object.hasOwn(d, 'stage')) d.stage = 'بدوی';
  if (!stages.includes(d.stage)) fail();
  strings(d, ['court', 'body']);
  for (const x of [...d.people, ...d.claims]) {
    if (!Object.hasOwn(x, 'id')) x.id = uid();
    id(x.id);
  }
  for (const p of d.people) {
    only(p, ['id','role','kind','name','family','nationalId','details']);
    strings(p, ['name', 'family', 'nationalId', 'details']);
    if (!roles.includes(p.role) || !['person', 'org'].includes(p.kind)) fail();
    if (p.kind === 'org' && p.family) fail();
  }
  for (const c of d.claims) {
    only(c, ['id','title','detail','amount','property']);
    strings(c, ['title', 'detail', 'amount', 'property']);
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
  data.people.sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role));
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
    c.append(p.role, el('small', org ? 'حقوقی' : 'حقیقی'));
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
      x = field(r, c, 'title', 'عنوان خواسته');
    x.setAttribute('list', 'titles');
    x.placeholder = 'انتخاب یا تایپ عنوان';
    field(r, c, 'detail', 'توضیح خواسته', true);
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
    fileCell(r.insertCell(), a);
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
for (let role of roles) {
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
$('addPerson').onclick = () => $('personDialog').showModal();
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
  document.title = 'دادفُرم | دادخواست ' + data.stage;
  $('stageNote').hidden = data.stage === 'بدوی';
  changed();
};
$('court').oninput = () => {
  data.court = $('court').value;
  changed();
};
window.addEventListener('resize', () => document.querySelectorAll('td textarea').forEach(resize));
window.onbeforeunload = (e) => {
  if (dirty || busy) {
    e.preventDefault();
    e.returnValue = '';
  }
};
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();
$('info').onclick = () => $('help').showModal();
