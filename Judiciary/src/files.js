const LIMIT = 500000,
  MAX_PAGES = 120;
const decode = (b64) => Uint8Array.from(atob(b64), (s) => s.charCodeAt(0));
function encode(u) {
  let s = '';
  for (let i = 0; i < u.length; i += 16384) s += String.fromCharCode(...u.subarray(i, i + 16384));
  return btoa(s);
}
let pdfPromise;
async function pdfLib() {
  function moduleUrl(id) {
    return URL.createObjectURL(
      new Blob([fflate.gunzipSync(decode($(id).textContent))], { type: 'text/javascript' }),
    );
  }
  if (!pdfPromise)
    pdfPromise = import(moduleUrl('pdf-lib')).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = moduleUrl('pdf-worker');
      return lib;
    });
  return pdfPromise;
}
function canvas(w, h) {
  let c = el('canvas');
  c.width = Math.max(1, Math.floor(w));
  c.height = Math.max(1, Math.floor(h));
  const ctx = c.getContext('2d', { alpha: false });
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  return c;
}
async function jpeg(source) {
  let scale = 1;
  for (let step = 0; step < 22; step++) {
    const c = step ? canvas(source.width * scale, source.height * scale) : source;
    if (step) c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
    const at = (q) =>
      new Promise((resolve, reject) =>
        c.toBlob(
          (b) => (b ? resolve(b) : reject(Error('تولید تصویر ناموفق بود.'))),
          'image/jpeg',
          q / 100,
        ),
      );
    let best = await at(98);
    if (best.size <= LIMIT) return best;
    best = await at(80);
    if (best.size <= LIMIT) {
      let lo = 81,
        hi = 97;
      while (lo <= hi) {
        const q = (lo + hi) >> 1,
          b = await at(q);
        if (b.size <= LIMIT) {
          best = b;
          lo = q + 1;
        } else hi = q - 1;
      }
      return best;
    }
    scale *= Math.max(0.6, Math.min(0.92, Math.sqrt(LIMIT / best.size) * 0.98));
    if (step) c.width = 1;
  }
  throw Error('کاهش حجم به حد مجاز ممکن نشد.');
}
async function convert(f, put) {
  if (f.size > 80000000) throw Error('حد ورودی هر فایل ۸۰ مگابایت است.');
  if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
    const lib = await pdfLib();
    const task = lib.getDocument({
      data: new Uint8Array(await f.arrayBuffer()),
      isEvalSupported: false,
      useWasm: false,
      stopAtErrors: true,
      enableXfa: false,
    });
    try {
      const doc = await task.promise;
      for (let i = 1; i <= doc.numPages; i++) {
        say('تبدیل صفحهٔ ' + fa(i) + ' از ' + fa(doc.numPages) + ' …', false, 0);
        const p = await doc.getPage(i),
          v = p.getViewport({ scale: 1 });
        const scale = Math.min(
          240 / 72,
          4200 / Math.max(v.width, v.height),
          Math.sqrt(12500000 / (v.width * v.height)),
        );
        const viewport = p.getViewport({ scale }),
          c = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        await p.render({ canvasContext: c.getContext('2d'), viewport, background: 'white' }).promise;
        await put(await jpeg(c));
        c.width = 1;
        p.cleanup();
      }
    } finally {
      await task.destroy();
    }
  } else {
    if (!/\.(jpe?g|png|webp)$/i.test(f.name)) throw Error('فقط PDF، JPG، PNG و WebP مجاز است.');
    const magic = await f.slice(0, 12).arrayBuffer(),
      u = new Uint8Array(magic),
      jpg = u[0] === 255 && u[1] === 216;
    if (!jpg && !(u[0] === 137 && u[1] === 80) && String.fromCharCode(...u.slice(8, 12)) !== 'WEBP')
      throw Error('تصویر نامعتبر است.');
    const bitmap = await createImageBitmap(f);
    try {
      if (jpg && f.size <= LIMIT) {
        await put(f);
        return;
      }
      let s = Math.min(
        1,
        5000 / Math.max(bitmap.width, bitmap.height),
        Math.sqrt(16000000 / (bitmap.width * bitmap.height)),
      );
      const c = canvas(bitmap.width * s, bitmap.height * s);
      c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
      await put(await jpeg(c));
      c.width = 1;
    } finally {
      bitmap.close();
    }
  }
}
async function attach(a, files) {
  if (busy || view) return;
  busy = true;
  document.querySelector('main').inert = true;
  document.querySelector('nav').inert = true;
  const pending = [],
    existing = data.docs.reduce((s, x) => s + x.files.length, 0);
  try {
    for (const f of files) {
      say('آماده‌سازی تصویر…', false, 0);
      await convert(f, async (b) => {
        if (b.size > LIMIT || !b.size) throw Error('حجم خروجی نامعتبر است.');
        if (pending.length + existing >= MAX_PAGES)
          throw Error('برای بیش از ۱۲۰ تصویر از ابزار پایتون استفاده کنید.');
        pending.push(encode(new Uint8Array(await b.arrayBuffer())));
      });
    }
    for (const img of pending) {
      let id = uid();
      assets[id] = img;
      a.files.push(id);
    }
    changed();
    render();
    say(fa(pending.length) + ' تصویر اضافه شد. برای بازبینی روی نام هر تصویر بزنید.');
  } catch (e) {
    console.error(e);
    say(
      'این نوبت چیزی اضافه نشد. ' +
        (e.name === 'PasswordException' ? 'PDF رمزدار است.' : e.message) +
        ' در صورت نیاز از ابزار پایتون استفاده کنید.',
      true,
      12000,
    );
  } finally {
    busy = false;
    document.querySelector('main').inert = false;
    document.querySelector('nav').inert = false;
  }
}
function fileCell(cell, a) {
  const control = el('div', null, 'files');
  control.append(
    btn('＋ فایل', () => pick('.jpg,.jpeg,.png,.webp,.pdf', (fs) => attach(a, fs), true), 'افزودن فایل'),
    el('small', fa(a.files.filter((k) => Object.hasOwn(assets, k)).length) + ' تصویر'),
  );
  cell.append(control);
  a.files.forEach((key,i) => cell.append(pageLine(a,i,true)));
}
$('image').onclick = () => $('image').classList.toggle('full');
const pageName = (row, i) => `${row}-${i+1}.jpg`;
function attachmentList(d) {
  const offset = d.reasons.filter(r => r.on).length;
  return d.docs.flatMap((doc,j) => doc.files.map((key,i) => ({key,name:pageName(offset+j+1,i)})));
}
function pageLine(a,i,editable) {
  const k = a.files[i], name = pageName(numbers.get(a.id),i);
  const line = el('div',null,'page');
  if (Object.hasOwn(assets,k)) {
    const open = btn(name, () => {
      const bytes = decode(assets[k]);
      $('imageTitle').textContent = name + ' · ' + Math.ceil(bytes.length/1000) + ' KB';
      $('imageTitle').dir = 'ltr';
      $('image').src = 'data:image/jpeg;base64,' + assets[k];
      $('image').className = '';
      $('downloadImage').onclick = () => saveBlob(name,bytes,'image/jpeg');
      $('imageDialog').showModal();
    });
    open.className = 'fileName';
    open.title = 'مشاهده تصویر';
    line.append(open,btn('کپی مسیر',()=>copyPath(name)));
  } else line.append(el('small',name + ' | فایل همراه نیست','missing'));
  if (editable) {
    const remove = btn('×', () => {
      if (!confirm('این تصویر حذف شود؟')) return;
      a.files.splice(i,1);
      releaseImage(k);
      changed(); render();
    },'حذف تصویر');
    remove.className = 'removePage';
    line.append(remove);
  }
  return line;
}
// File inputs deliberately hide the original directory. Never substitute the
// directory of the program for that of a different, imported case.
function directFile() {
  return data === openedData && state.view && location.protocol === 'file:';
}
function siblingPath(name) {
  if (!directFile()) return name;
  const url = new URL(name,location.href);
  const path = decodeURIComponent(url.pathname);
  if (url.host) return ('//' + url.host + path).replaceAll('/','\\');
  return /^\/[a-z]:\//i.test(path) ? path.slice(1).replaceAll('/','\\') : path;
}
async function copyPath(name) {
  const path = siblingPath(name);
  if (!await copyContent(path)) return prompt('مسیر را کپی کنید:',path);
  say(path === name ? 'نام نسبی کپی شد. برای مسیر کامل، HTML ذخیره‌شده را مستقیم باز کنید.' :
    'مسیر کنار HTML کپی شد. مطمئن شوید تصویر درست در این مسیر ذخیره شده است.');
}
function exportPages() {
  const pages = attachmentList(data);
  if (pages.some(p => !Object.hasOwn(assets,p.key))) throw Error('فایل‌های پیوست ناقص‌اند. ابتدا آن‌ها را اصلاح کنید.');
  return pages;
}
async function saveAttachments() {
  if (busy) return;
  if (!window.showDirectoryPicker) {
    if (confirm('انتخاب پوشه در این مرورگر ممکن نیست. ZIP تصاویر را دریافت و کنار HTML استخراج می‌کنید؟')) bundle('JPG');
    return;
  }
  let written = 0;
  try {
    const pages = exportPages();
    busy = true;
    document.querySelector('main').inert = document.querySelector('nav').inert = true;
    const dir = await window.showDirectoryPicker({mode:'readwrite'});
    if (directFile()) {
      const htmlName = decodeURIComponent(location.pathname.split('/').at(-1));
      try { await dir.getFileHandle(htmlName); }
      catch { throw Error('پوشه‌ای را انتخاب کنید که همین فایل HTML در آن قرار دارد.'); }
    }
    const pending = [];
    for (const item of pages) {
      try {
        const handle = await dir.getFileHandle(item.name);
        const existing = await handle.getFile();
        if (existing.size > LIMIT || encode(new Uint8Array(await existing.arrayBuffer())) !== assets[item.key])
          throw Error('فایل متفاوت هم‌نام وجود دارد: ' + item.name + '؛ پرونده را در پوشه‌ای تازه باز کنید.');
      } catch (err) {
        if (err.name !== 'NotFoundError') throw err;
        pending.push(item);
      }
    }
    for (const {name,key} of pending) {
      const handle = await dir.getFileHandle(name,{create:true});
      if ((await handle.getFile()).size) throw Error('فایل هم‌نام ایجاد شده است: ' + name);
      const stream = await handle.createWritable();
      try { await stream.write(decode(assets[key])); await stream.close(); }
      catch (error) { await stream.abort().catch(()=>{}); throw error; }
      written++;
    }
    say(fa(written) + ' تصویر ذخیره شد؛ ' + fa(pages.length-written) + ' تصویر از قبل موجود بود.');
  } catch (err) {
    if (err.name !== 'AbortError' || written) say('ذخیره متوقف شد (' + fa(written) + ' تصویر ذخیره شد). ' + err.message,true,10000);
  } finally {
    document.querySelector('main').inert = document.querySelector('nav').inert = false;
    busy = false;
  }
}
function bundle(kind) {
  if (busy) return;
  try {
    const files = Object.create(null), pages = exportPages();
    if (kind === 'Agent') files['case.json'] = fflate.strToU8(json(caseData()));
    if (kind === 'Case') files['DadForm-Current.html'] = fflate.strToU8(serializeHTML(true));
    for (const {name,key} of pages) files[(kind === 'Agent' ? 'numbered/' : '') + name] = decode(assets[key]);
    saveBlob('DadForm-' + kind + '.zip',fflate.zipSync(files,{level:0}),'application/zip');
  } catch (err) { alert(err.message); }
}
$('zip').onclick = () => bundle('JPG');
$('saveZip').onclick = () => bundle('Agent');
$('caseZip').onclick = () => bundle('Case');
