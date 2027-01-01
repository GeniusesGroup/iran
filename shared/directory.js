// The directory is independent of every case. Copy only the public fields of the chosen record.
let contacts = [], bookDirty = false, editingContact = null;
const identityFields = ['name','family','nationalId','details'];
const contactFields = ['kind', ...identityFields];
const normalizeSearch = s => s.trim().toLowerCase().replaceAll('ي','ی').replaceAll('ك','ک')
  .replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15)).replace(/[\s‌]+/g,' ');
const filterKind = () => ({'civil-registry':'person',deeds:'org'})[currentRoute];
function updateBookStatus(value) {
  bookDirty = value;
  $('bookStatus').textContent = value ? 'تغییرات دفتر ذخیره نشده است.' : '';
}
function displayBook() {
  const kind = filterKind();
  $('directoryTitle').textContent = kind === 'person' ? 'ثبت احوال · اشخاص حقیقی' :
    kind === 'org' ? 'ثبت اسناد و املاک · اشخاص حقوقی' : 'دفتر اشخاص و سازمان‌ها';
  $('directoryIntro').textContent = kind ? 'این صفحه فقط برای مدیریت محلی مشخصات است؛ ثبت رسمی یا استعلام انجام نمی‌شود.' :
    'درج در پرونده یک کپی مستقل می‌سازد. تغییر یا حذف رکورد دفتر روی پرونده‌های قبلی اثر ندارد.';
  const role = $('contactRole'), previous = role.value;
  role.replaceChildren(...caseRoles(data).map(s => new Option(s,s)));
  if (caseRoles(data).includes(previous)) role.value = previous;
  $('bookSearch').value = '';
  listContacts();
}
function listContacts() {
  const kind = filterKind(), q = normalizeSearch($('bookSearch').value), list = $('contactList');
  list.replaceChildren();
  for (const entry of contacts) {
    const {name, family, nationalId, details} = entry;
    if (kind && entry.kind !== kind) continue;
    if (!normalizeSearch([name,family,nationalId].join(' ')).includes(q)) continue;
    const row = el('div',null,'entry'), info = el('div');
    info.append(el('strong',[name,family].filter(Boolean).join(' ')),
      el('small',[entry.kind === 'org' ? 'حقوقی' : 'حقیقی', nationalId, details].filter(Boolean).join(' · ')));
    row.append(info,btn('درج در پرونده',()=>insertContact(entry)),btn('ویرایش',()=>editContact(entry)),btn('حذف',()=>{
      if (!confirm('فقط این رکورد از دفتر جاری حذف شود؟')) return;
      contacts = contacts.filter(c=>c!==entry); updateBookStatus(true); listContacts();
    }));
    list.append(row);
  }
  if (!list.childElementCount) list.append(el('p',q ? 'نتیجه‌ای پیدا نشد.' : 'هنوز رکوردی در این بخش نیست. «ثبت مشخصات» یا «ورود دفتر JSON» را بزنید.'));
}
function insertContact(entry) {
  const role = $('contactRole').value;
  if (!caseRoles(data).includes(role) || busy) return;
  let row = data.people.find(p => p.role === role && identityFields.every(k => !p[k]));
  if (!row) {
    if (data.people.length >= 1000) return alert('حداکثر تعداد ردیف‌های اشخاص پر شده است.');
    row = person(role,entry.kind); data.people.push(row);
  }
  for (const k of contactFields) row[k] = entry[k];
  view = false; changed(); navigate('form');
  const cell = $('people').rows[data.people.indexOf(row)].querySelector('textarea');
  cell.scrollIntoView({block:'center'}); cell.focus({preventScroll:true});
}
function editContact(entry = {}) {
  editingContact = contacts.includes(entry) ? entry : null;
  $('contactKind').value = filterKind() || entry.kind || 'person';
  $('contactKind').disabled = !!filterKind();
  $('contactName').value = entry.name || '';
  $('contactFamily').value = entry.family || '';
  $('contactId').value = entry.nationalId || '';
  $('contactDetails').value = entry.details || '';
  $('contactKind').onchange(); $('contactDialog').showModal(); $('contactName').focus();
}
$('contactKind').onchange = () => {
  const org = $('contactKind').value === 'org';
  $('contactFamilyField').hidden = org;
  $('contactNameLabel').textContent = org ? 'نام سازمان / شرکت' : 'نام';
};
function checkContact(c) {
  strings(c,contactFields);
  if (!['person','org'].includes(c.kind) || Object.keys(c).some(k=>!contactFields.includes(k)) ||
      !c.name.trim() || c.name.length>300 || c.family.length>300 || c.nationalId.length>40 ||
      c.details.length>4000 || (c.kind==='org' && c.family)) throw Error('نام یا ساختار رکورد دفتر معتبر نیست.');
  return c;
}
function checkBook(list) {
  if (!Array.isArray(list) || list.length > 2000) throw Error('دفتر باید حداکثر ۲۰۰۰ رکورد داشته باشد.');
  const used = new Set();
  for (const row of list) {
    const c = checkContact(row), id = normalizeSearch(c.nationalId);
    if (!id) continue;
    if (used.has(id)) throw Error('شناسهٔ ملی تکراری است. رکورد موجود را ویرایش کنید.');
    used.add(id);
  }
  return list;
}
$('contactForm').onsubmit = event => {
  event.preventDefault();
  const kind = $('contactKind').value;
  const c = {kind, name:$('contactName').value.trim(), family:kind==='org' ? '' : $('contactFamily').value.trim(),
    nationalId:$('contactId').value.trim(), details:$('contactDetails').value.trim()};
  try {
    contacts = checkBook(editingContact ? contacts.map(item=>item===editingContact?c:item) : [...contacts,c]);
  } catch(e) { alert(e.message); return; }
  $('contactDialog').close(); updateBookStatus(true);
  if (currentRoute==='form') say('در دفتر این نوبت ثبت شد. برای نگهداری، از دفتر خروجی JSON بگیرید.');
  else listContacts();
};
$('bookSearch').oninput = listContacts;
$('addContact').onclick = () => editContact();
$('writeDirectory').onclick = () => {
  if (filterKind() && !confirm('خروجی دفتر شامل همهٔ اشخاص و سازمان‌هاست، نه فقط این بخش. ادامه می‌دهید؟')) return;
  saveBlob('iran-directory.json',json({schema:'iran-directory/1',contacts}),'application/json');
  updateBookStatus(false); say('پیش از بستن، فایل دانلودشده را بررسی کنید.');
};
$('readDirectory').onclick = () => pick('.json',async ([file]) => {
  if (file.size>64000000) throw Error('فایل دفتر بیش از حد بزرگ است.');
  const next = JSON.parse(await file.text());
  if (next?.schema !== 'iran-directory/1') throw Error('فایل دفتر اشخاص و سازمان‌ها را انتخاب کنید.');
  checkBook(next.contacts);
  if (contacts.length || bookDirty) {
    if (!confirm('کل دفتر اشخاص و سازمان‌های این نوبت جایگزین شود؟ ابتدا تغییرات را ذخیره کنید.')) return;
  }
  contacts = next.contacts; updateBookStatus(false); $('bookSearch').value=''; listContacts();
});
