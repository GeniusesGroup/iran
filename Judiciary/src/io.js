function caseData() {
  data.body = templateText();
  return data;
}
function snapshot() {
  const root = $('snapshot'),
    header = el('header');
  header.append(el('h1', caption()), el('strong', [data.court, data.province && 'استان ' + data.province, data.county].filter(Boolean).join(' · ')));
  root.replaceChildren(header);
  let index = 0;
  function section(title) {
    const s = el('section'),
      r = el('div', null, 'row'),
      h = el('h2');
    h.append(el('i', fa(++index)), title);
    r.append(h);
    s.append(r);
    root.append(s);
    return s;
  }
  function table(s, head, widths, rows) {
    if (!rows.length) return;
    const div = el('div', null, 'scroll'),
      t = el('table'),
      cg = el('colgroup');
    for (let w of widths) {
      let col = el('col');
      if (w) col.style.width = w + '%';
      cg.append(col);
    }
    t.append(cg);
    let hr = t.createTHead().insertRow();
    for (let label of head) hr.append(el('th', label));
    let body = t.createTBody();
    for (let values of rows) {
      let r = body.insertRow();
      if (values.group) r.className = 'group';
      for (const [i,v] of values.entries()) {
        const cell = r.insertCell();
        cell.textContent = v;
        if (rows === people && (i === 2 || i === 3)) cell.className = 'copyName';
      }
    }
    div.append(t);
    s.append(div);
    return body;
  }
  let prev, n;
  const people = data.people
    .filter((p) => p.name || p.family || p.nationalId || p.details)
    .map((p) => {
      let group = p.role !== prev;
      if (group) n = 0;
      prev = p.role;
      const a = [
        fa(++n),
        p.role + ' · ' + (p.kind === 'org' ? 'حقوقی' : 'حقیقی'),
        p.name, p.family,
        p.nationalId,
        p.details,
      ];
      a.group = group;
      return a;
    });
  if (people.length)
    table(
      section('اشخاص پرونده'),
      ['ردیف', 'سمت و نوع', 'نام / شخص حقوقی', 'نام خانوادگی', 'کد / شناسه ملی', 'مشخصات'],
      [6, 18, 16, 17, 17, 0],
      people,
    );
  let claims = data.claims
    .filter((c) => c.title || c.detail || c.amount || c.property)
    .map((c, i) => [fa(i + 1), c.title, c.detail, c.amount, c.property]);
  if (claims.length && criminal(data))
    table(section('موضوع‌های شکایت'), ['ردیف','موضوع شکایت','شرح، زمان و محل وقوع'], [6,32,0], claims.map(r=>r.slice(0,3)));
  else if (claims.length)
    table(
      section('خواسته‌ها (ریال)'),
      ['ردیف', 'عنوان', 'توضیح', 'مقوّم به', 'ارزش منطقه‌ای ملک'],
      [6, 25, 0, 15, 15],
      claims,
    );
  const reasons = data.reasons
    .filter((a) => a.on)
    .map((a) => [fa(numbers.get(a.id)), a.title, a.detail]);
  const shownDocs = data.docs
    .filter(
      (a) =>
        a.title ||
        a.number ||
        a.date ||
        a.files.length ||
        [...box.querySelectorAll('.tag')].some((t) => t.dataset.ref === a.id),
    );
  const docs = shownDocs.map((a) => [
      fa(numbers.get(a.id)),
      a.title || '[بدون عنوان]',
      a.number,
      a.date,
      a.files.some((k) => !Object.hasOwn(assets, k)) ? 'پیوست ناقص' : fa(a.files.length),
    ]);
  if (reasons.length || docs.length) {
    const s = section('دلایل و منضمات');
    table(s, ['ردیف', 'دلیل', 'توضیح'], [6, 35, 0], reasons);
    if (docs.length && reasons.length) s.append(el('h3', 'مدارک پیوست', 'row sub'));
    const rows = table(s, ['ردیف', 'مدرک', 'شماره مدرک', 'تاریخ', 'فایل‌های پیوست'], [6, 0, 19, 14, 26], docs);
    if (shownDocs.some(a => a.files.length)) {
      s.firstChild.append(btn('ذخیرهٔ پیوست‌ها', saveAttachments));
      s.append(el('small', 'برای کپی مسیر کامل، HTML را مستقیماً از پوشهٔ خودش باز کنید و تصاویر را کنار آن ذخیره کنید. پیش از استفاده، فایل‌ها را بررسی کنید.', 'hint attachmentHint'));
      shownDocs.forEach((a,i) => {
        const cell = rows.rows[i].cells[4];
        cell.className = 'attachments';
        a.files.forEach((key,j) => cell.append(pageLine(a,j,false)));
      });
    }
  }
  let prose = el('div', null, 'prose');
  prose.append(safeRich(box));
  for (let t of prose.querySelectorAll('.tag'))
    if (!numbers.has(t.dataset.ref)) t.classList.add('missing');
  const description = section('شرح ' + data.formType);
  const copy = btn('کپی',copyBody);
  copy.className = 'primary';
  description.firstChild.append(copy);
  description.append(prose);
}
$('snapshot').ondblclick = event => {
  const cell = event.target.closest('.copyName');
  if (cell) getSelection().selectAllChildren(cell);
};
function mode(readonly) {
  view = readonly;
  $('workspace').hidden = view;
  $('snapshot').hidden = !view;
  if (view) snapshot();
  else render();
  $('preview').textContent = view ? 'ویرایش' : 'پیش‌نمایش';
  $('editMode').textContent = view ? 'ویرایش فرم' : 'حالت نمایش';
  $('mode').textContent = view ? 'نمایش' : 'ویرایش';
}
function load(d, html = '') {
  data = validate(d);
  range = null;
  $('province').querySelector('option[data-custom]')?.remove();
  if (d.province && !Object.hasOwn(places,d.province)) {
    const extra = new Option(d.province,d.province);
    extra.dataset.custom = 'yes'; $('province').add(extra);
  }
  for (const key of ['formType','stage','court','province','county']) $(key).value = data[key];
  locationList(); headings();
  plainBody(d.body);
  if (html) {
    const tmp = el('template');
    tmp.innerHTML = html;
    box.replaceChildren(safeRich(tmp.content));
    if (templateText() !== d.body) plainBody(d.body);
  }
  render();
  mode(view);
}
$('preview').onclick = () => mode(!view);
$('editMode').onclick = () => {
  $('settings').close();
  mode(!view);
};
$('pdf').onclick = () => {
  if (validRefs()) window.print();
};
window.onbeforeprint = snapshot;
function serializeHTML(clean) {
  snapshot();
  const doc = template.cloneNode(true),
    get = (k) => doc.querySelector('#' + k);
  get('snapshot').replaceChildren(...[...$('snapshot').childNodes].map((n) => n.cloneNode(true)));
  doc.querySelector('title').textContent = 'دادفُرم | ' + caption();
  get('state').textContent = json({ ...state, view: true, rich: currentRich() });
  get('case-data').textContent = json(caseData());
  get('history-data').textContent = clean ? '[]' : json(versions);
  get('assets').textContent = json(collectImages(clean ? [data] : [...versions.map(v => v.data), data], assets));
  return '<!doctype html>\n' + doc.outerHTML;
}
function downloadHTML(clean = false) {
  const name = clean ? 'DadForm-Current' : 'DadForm-v' + versions.length + '-' + versions.at(-1).id.slice(1,9);
  saveBlob(name + '.html', serializeHTML(clean), 'text/html;charset=utf-8');
  if (!clean) {
    dirty = false;
    $('draftStatus').textContent = '';
    drawLog();
  }
  say('درخواست دانلود ارسال شد. پیش از بستن، فایل ذخیره‌شده را بررسی کنید.');
}
$('save').onclick = () => saveRevision();
$('saveJson').onclick = () => saveBlob('case.json', json(caseData()), 'application/json');
async function readAgent(f) {
  if (!/\.zip$/i.test(f.name)) {
    if (f.size > 4000000) throw Error('حجم JSON زیاد است.');
    return [validate(JSON.parse(await f.text())), assets];
  }
  if (f.size > 65000000) throw Error('بسته بیش از حد بزرگ است.');
  const names = new Set(),
    invalid = () => {
      throw Error('از بستهٔ ZIP بدون فشرده‌سازی دادفرم استفاده کنید.');
    };
  const files = fflate.unzipSync(new Uint8Array(await f.arrayBuffer()), {
    filter: (e) => {
      if (
        e.compression !== 0 ||
        names.has(e.name) ||
        names.size > MAX_PAGES ||
        e.originalSize !== e.size ||
        e.size > (e.name === 'case.json' ? 4000000 : LIMIT) ||
        !(e.name === 'case.json' || /^files\/[-\w]{1,70}\.jpg$/.test(e.name) || /^numbered\/[1-9]\d*-[1-9]\d*\.jpg$/.test(e.name))
      )
        invalid();
      names.add(e.name);
      return true;
    },
  });
  if (!files['case.json']) invalid();
  const d = validate(JSON.parse(fflate.strFromU8(files['case.json']))),
    images = Object.create(null);
  const numbered = [...names].some(n => n.startsWith('numbered/'));
  if (names.size !== keysOf(d).length + 1) invalid();
  for (const {key:k,name} of attachmentList(d)) {
      const b = files[numbered ? 'numbered/' + name : 'files/' + k + '.jpg'];
      if (!b || b[0] !== 255 || b[1] !== 216 || b.length > LIMIT) invalid();
      const im = await createImageBitmap(new Blob([b], { type: 'image/jpeg' }));
      im.close();
      images[k] = encode(b);
    }
  return [d, images];
}
$('loadJson').onclick = () =>
  pick('.json,.zip', async ([f]) => {
    const [d, pool] = await readAgent(f);
    if (
      !confirm(
        'ورود دادهٔ جدید، تاریخچه و قالب‌بندی فعلی را پاک می‌کند. ابتدا HTML را ذخیره کنید. برای همکاری از «ادغام» استفاده کنید. ادامه می‌دهید؟',
      )
    )
      return;
    const next = Object.create(null);
    for (let a of d.docs) for (let k of a.files) if (Object.hasOwn(pool, k)) next[k] = pool[k];
    versions = [];
    drawLog();
    assets = next;
    $('settings').close();
    view = false;
    load(d);
    changed();
    if (d.docs.some((a) => a.files.some((k) => !Object.hasOwn(assets, k))))
      say('فایل‌های ارجاع‌شده همراه JSON نیستند. موارد قرمز را بازبینی کنید.', true);
  });
function titles() {
  const source = criminal(data) ? offences : state.titles;
  $('titles').replaceChildren(...source.map((t) => new Option(t, t)));
}
function cleanList(v) {
  if (
    !Array.isArray(v) ||
    v.length > 5000 ||
    !v.every((t) => typeof t === 'string' && t.length <= 300 && !/[\r\n]/.test(t))
  )
    throw Error('فهرست باید آرایه‌ای از عنوان‌های متنی کوتاه باشد.');
  const a = [...new Set(v.map((t) => t.trim()).filter(Boolean))];
  if (!a.length) throw Error('فهرست خالی است.');
  return a;
}
const catalogURL = 'https://raw.githubusercontent.com/GeniusesGroup/iran/main/Judiciary/claims.json';
function editList(list) {
  $('catalog').value = cleanList(list).join('\n');
  $('catalog').oninput();
}
$('catalog').oninput = () =>
  ($('total').textContent =
    fa(
      $('catalog')
        .value.split('\n')
        .filter((t) => t.trim()).length,
    ) + ' عنوان');
$('gear').onclick = () => {
  editList(state.titles);
  selectTab($('tabCase'));
  $('listMsg').textContent = '';
  $('settings').showModal();
};
$('applyList').onclick = () => {
  try {
    state.titles = cleanList($('catalog').value.split('\n'));
    titles();
    changed();
    $('settings').close();
    say('برای ماندگاری تنظیمات، خروجی HTML بگیرید.');
  } catch (e) {
    $('listMsg').textContent = e.message;
  }
};
$('getList').onclick = () => {
  try {
    saveBlob('claims.json', json(cleanList($('catalog').value.split('\n'))), 'application/json');
  } catch (e) {
    $('listMsg').textContent = e.message;
  }
};
$('readList').onclick = () =>
  pick('.json', async ([f]) => {
    if (f.size > 1000000) throw Error('فهرست بزرگ است.');
    editList(JSON.parse(await f.text()));
    $('listMsg').textContent = 'پس از بازبینی، تغییرات را اعمال کنید.';
  });
$('fetchList').onclick = async () => {
  const msg = $('listMsg');
  try {
    $('fetchList').disabled = true;
    msg.textContent = 'در حال دریافت…';
    const res = await fetch(catalogURL, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok || +res.headers.get('content-length') > 1000000)
      throw Error('فایل مخزن یافت نشد یا بزرگ است.');
    const s = await res.text();
    if (s.length > 1000000) throw Error('فهرست بزرگ است.');
    editList(JSON.parse(s));
    msg.textContent = 'نسخهٔ دریافتی را بررسی و سپس اعمال کنید.';
  } catch (e) {
    msg.textContent = 'به‌روزرسانی نشد. ' + e.message;
  } finally {
    $('fetchList').disabled = false;
  }
};
window.DadForm = Object.freeze({
  read: () => structuredClone(caseData()),
  check: () => ({
    missingRefs: [...box.querySelectorAll('.missing')].map((t) => t.dataset.ref),
    missingFiles: data.docs.flatMap((a) => a.files).filter((k) => !Object.hasOwn(assets, k)),
  }),
});
const openedData = JSON.parse($('case-data').textContent);
load(openedData, state.rich);
drawLog();
document.fonts.ready.then(() => {
  if (!view) document.querySelectorAll('td textarea').forEach(resize);
});
