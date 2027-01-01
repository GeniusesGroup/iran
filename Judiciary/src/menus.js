// Keep menus independent of the document so that downloads only contain a clean template.
const menus = [...document.querySelectorAll('nav details')];
function closeMenus(except) {
  for (const m of menus) if (m !== except) m.open = false;
}
document.addEventListener('click', e => closeMenus(e.target.closest('summary')?.parentElement));
document.addEventListener('keydown',e => {
  if (e.key === 'Escape') {
    menus.find(m=>m.open)?.querySelector('summary').focus();
    closeMenus();
  }
});
const tabs = [...$('settings').querySelectorAll('[role=tab]')];
function selectTab(current) {
  for (const tab of tabs) {
    const active = current === tab;
    tab.setAttribute('aria-selected',String(active));
    tab.tabIndex = active ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !active;
  }
}
for (const [i,tab] of tabs.entries()) {
  tab.onclick = () => selectTab(tab);
  tab.onkeydown = e => {
    const dest = {ArrowLeft:i+1,ArrowRight:i-1,Home:0,End:tabs.length-1}[e.key];
    if (!Number.isInteger(dest)) return;
    e.preventDefault();
    const next = tabs[(dest + tabs.length) % tabs.length];
    selectTab(next); next.focus();
  };
}
$('moreHelp').onclick = () => $('help').showModal();
$('importBranch').onclick = () => { navigate('history'); $('merge').click(); };
$('importList').onclick = () => {
  $('gear').click(); selectTab($('tabList')); $('readList').click();
};
$('exportList').onclick = () => saveBlob('claims.json',json(state.titles),'application/json');
$('openHTML').onclick = $('historyOpen').onclick = () => pick('.html,.htm', ([f]) => openCaseFile(f));
async function openCaseFile(f) {
  const origin = currentRoute;
  const {list,images,priorHistory,settings} = await readBranch(f,true);
  if (busy || origin !== currentRoute) return;
  const catalog = cleanList(settings.titles);
  if (!confirm('نسخه‌ها و تنظیمات کنونی با پروندهٔ انتخابی جایگزین شوند؟ ابتدا تغییرات را ذخیره کنید. برای بررسی تغییرات همکار از ادغام استفاده کنید.')) return;
  const previous = {data:structuredClone(caseData()), rich:currentRich(), assets, titles:state.titles,view};
  try {
    const head = list.at(-1);
    state.titles = catalog; assets = images; view = true;
    load(structuredClone(head.data), head.rich);
  } catch (error) {
    state.titles = previous.titles; assets = previous.assets; view = previous.view;
    load(previous.data,previous.rich); throw error;
  }
  versions = priorHistory ? list : [];
  drawLog(); dirty = false; $('draftStatus').textContent = '';
  closeReview();
  if (origin === 'history') showHistory(); else navigate('form');
  say('فقط داده‌های پرونده وارد شد؛ برنامه از همین نسخه اجرا می‌شود.');
}
