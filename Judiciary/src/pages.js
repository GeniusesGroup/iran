// Hash routes keep even downloaded HTML files self-contained under file://.
const pages = {
  form: ['formPage','ثبت دادخواست و شکواییه','دادفُرم'],
  cases: ['casePage','فهرست دادخواست‌ها و شکواییه‌ها','دادفُرم'],
  history: ['historyPanel','تاریخچه، مقایسه و ادغام','دادفُرم'],
  directory: ['directoryPage','اشخاص و سازمان‌ها','دفتر ایران'],
  'civil-registry': ['directoryPage','ثبت احوال','ثبت احوال'],
  deeds: ['directoryPage','ثبت اسناد و املاک','ثبت اسناد']
};
let currentRoute;
const selectedCases = new Map();
const freshCase = @@BLANK@@;
$('reviewSlot').append($('review'));
function describeCase(d) {
  return [criminal(d)?d.formType:d.formType+' '+d.stage, d.court, d.province, d.county,
    d.claims.find(c=>c.title)?.title].filter(Boolean).join(' · ');
}
function showHistory() {
  $('historySummary').textContent = 'پروندهٔ جاری: ' + describeCase(data);
  drawLog();
}
function navigate(key) {
  if (busy) return;
  if (location.hash !== '#'+key) location.hash = key;
  changePage();
}
function changePage() {
  const requested = location.hash.slice(1);
  const key = Object.hasOwn(pages,requested) ? requested : 'form';
  if (busy) { location.hash = currentRoute; return; }
  if (key === currentRoute) return;
  if (review) closeReview();
  currentRoute = key;
  $('settings').close(); closeMenus();
  const [target,title,brand] = pages[key], judiciary = target!=='directoryPage';
  for (const id of new Set(Object.values(pages).map(p=>p[0]))) $(id).hidden = id!==target;
  for (const id of ['preview','inMenu','gear','mode']) $(id).hidden = key!=='form';
  $('outMenu').hidden = key!=='form' && key!=='history';
  $('backToForm').hidden = key==='form';
  $('brandTitle').textContent = brand;
  const links = $('sectionLinks');
  links.replaceChildren(el('strong',judiciary?'قوهٔ قضاییه':brand));
  const sections = judiciary ? ['form','cases','history'] : key==='directory' ? ['directory','civil-registry','deeds'] : [key,'directory'];
  for (const dest of sections) {
    const link = el('button',pages[dest][1]); link.dataset.route = dest; links.append(link);
  }
  if (!judiciary) links.append(btn('ثبت مشخصات جدید',()=>editContact()),btn('ورود دفتر',()=>$('readDirectory').click()),btn('ذخیرهٔ دفتر',()=>$('writeDirectory').click()));
  for (const b of document.querySelectorAll('nav [data-route]')) {
    if (b.dataset.route===key) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current');
  }
  if (key==='form') mode(view);
  else if (key==='cases') { $('caseSearch').value = ''; listCases(); }
  else if (key==='history') showHistory();
  else displayBook();
  document.title = key==='form' ? 'دادفُرم | '+caption() : title+' | ایران';
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',changePage);
document.addEventListener('click',e=>{
  const action = e.target.closest('[data-route]');
  if (action) navigate(action.dataset.route);
});
function listCases() {
  const root = $('caseList'), q = normalizeSearch($('caseSearch').value);
  root.replaceChildren();
  function line(name,desc,...actions) {
    if (!normalizeSearch(name+' '+desc).includes(q)) return;
    const row=el('div',null,'entry'), info=el('div');
    info.append(el('strong',name),el('small',desc)); row.append(info,...actions); root.append(row);
  }
  line('پروندهٔ جاری'+(dirty?' · ذخیره‌نشده':''),describeCase(data),btn('ادامهٔ کار',()=>navigate('form')),btn('تاریخچه',()=>navigate('history')));
  for (const [id,{file,desc}] of selectedCases) {
    line(file.name,desc,btn('باز کردن',async()=>{
      try { await openCaseFile(file); } catch(e) { alert(e.message); }
    }),btn('حذف از فهرست',()=>{selectedCases.delete(id);listCases();}));
  }
  if (!root.childElementCount) root.append(el('p','نتیجه‌ای پیدا نشد.'));
}
$('caseSearch').oninput = listCases;
$('selectCases').onclick = () => pick('.html,.htm',async files=>{
  let invalid=0;
  for (const file of files) {
    try {
      if (file.size>150000000) throw Error();
      // Read just the early case block for the list. Revalidate the full document on open.
      const prefix = await file.slice(0,4100000).text();
      const match = /<script id="case-data" type="application\/json">([\s\S]*?)<\/script>/.exec(prefix);
      if (!match) throw Error();
      const d = validate(JSON.parse(match[1]));
      selectedCases.set(uid(),{file,desc:describeCase(d)});
    } catch { invalid++; }
  }
  listCases();
  if (invalid) say(fa(invalid)+' فایل نامعتبر یا بزرگ بود و به فهرست اضافه نشد.',true);
},true);
$('newCase').onclick = () => {
  if (!confirm('فرم جاری و تاریخچهٔ آن کنار گذاشته شوند؟ ابتدا از آن خروجی بگیرید. دفتر جدا می‌ماند.')) return;
  versions=[]; assets=Object.create(null); dirty=false; $('draftStatus').textContent='';
  view=false; load(structuredClone(freshCase)); drawLog(); navigate('form');
};
changePage();
