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
  a.files.forEach((k, i) => {
    const present = Object.hasOwn(assets, k),
      page = el('div', null, 'page');
    let title = 'صفحه ' + fa(i + 1);
    if (present) {
      const url = 'data:image/jpeg;base64,' + assets[k];
      let text =
        title +
        ' · ' +
        fa(
          Math.ceil(
            ((assets[k].length * 3) / 4 -
              (assets[k].endsWith('==') ? 2 : assets[k].endsWith('=') ? 1 : 0)) /
              1000,
          ),
        ) +
        ' KB';
      page.append(
        btn(
          text,
          () => {
            $('imageTitle').textContent = text;
            $('image').src = url;
            $('image').className = '';
            $('downloadImage').onclick = () => saveBlob(k + '.jpg', decode(assets[k]), 'image/jpeg');
            $('imageDialog').showModal();
          },
          'مشاهده تصویر',
        ),
      );
    } else page.append(el('small', title + ' | فایل همراه نیست', 'missing'));
    page.append(
      btn(
        '×',
        () => {
          if (confirm('این تصویر حذف شود؟')) {
            a.files.splice(i, 1);
            delete assets[k];
            changed();
            render();
          }
        },
        'حذف تصویر',
      ),
    );
    cell.append(page);
  });
}
$('image').onclick = () => $('image').classList.toggle('full');
function bundle(agent) {
  if (busy) return;
  let files = Object.create(null);
  if (agent) files['case.json'] = fflate.strToU8(json(caseData()));
  for (const a of data.docs)
    for (const [i, key] of a.files.entries()) {
      if (!Object.hasOwn(assets, key)) {
        alert('فایل‌های پیوست ناقص‌اند. ابتدا آن‌ها را اصلاح کنید.');
        return;
      }
      const name = agent
        ? 'files/' + key
        : 'row-' +
          String(numbers.get(a.id)).padStart(3, '0') +
          '-page-' +
          String(i + 1).padStart(3, '0');
      files[name + '.jpg'] = decode(assets[key]);
    }
  saveBlob(
    agent ? 'DadForm-Agent.zip' : 'DadForm-JPG.zip',
    fflate.zipSync(files, { level: 0 }),
    'application/zip',
  );
}
$('zip').onclick = () => bundle(false);
$('saveZip').onclick = () => bundle(true);
