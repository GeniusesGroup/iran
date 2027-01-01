// Offline synthetic case: exercise actual clipboard formats, ZIPs and directory writes.
const {chromium} = require(process.env.PW_MODULE || 'playwright-core');
const {unzipSync,zipSync} = require('fflate');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');
(async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'دادفرم # '));
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME,args:['--no-sandbox']});
  try {
    const p = await browser.newPage({permissions:['clipboard-read','clipboard-write']});
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{ if (/^https?:/.test(r.url())) errors.push(r.url()); });
    p.on('dialog',d=>{ if (d.type()==='alert') errors.push(d.message()); return d.accept(); });
    const go = async name => {
      await p.goto(pathToFileURL(name).href);
      await p.waitForFunction(()=>!!window.DadForm);
    };
    const choose = async (selector,file) => {
      const ev = p.waitForEvent('filechooser');
      await p.locator(selector).first().click();
      await (await ev).setFiles(file);
    };
    const download = async (id,menu=true) => {
      if (menu) await p.click('#outMenu summary');
      const ev = p.waitForEvent('download');
      await p.click('#'+id);
      const f = await ev, name = f.suggestedFilename();
      await f.saveAs(path.join(folder,name));
      return name;
    };
    const zip = async id => unzipSync(fs.readFileSync(path.join(folder,await download(id))));
    const copy = async () => {
      await p.evaluate(()=>navigator.clipboard.writeText('reset'));
      await p.getByRole('button',{name:'کپی',exact:true}).click();
      await p.waitForFunction(async()=>await navigator.clipboard.readText()!=='reset');
      const [text,html] = await p.evaluate(async()=>{
        const [item]=await navigator.clipboard.read();
        return Promise.all(['text/plain','text/html'].map(async type=>(await item.getType(type)).text()));
      });
      assert.match(text,/متن آزمایشی/); assert.match(text,/ردیف ۸/);
      assert.match(html,/<b[ >]/); assert.match(html,/rtl/); assert.match(html,/ردیف ۸/);
      assert.doesNotMatch(html,/data-ref|\[\[d1\]\]|کپی مسیر/);
    };
    await go(path.resolve(__dirname,'../Petition-Form.html'));
    await p.fill('#text','متن آزمایشی ');
    await p.evaluate(()=>getSelection().selectAllChildren(document.querySelector('#text')));
    await p.click('[data-cmd=bold]');
    await p.keyboard.press('End');
    await p.selectOption('#ref','d1');
    await copy();
    const images = await Promise.all(['.brand','#preview'].map(async selector=>({
      name:'synthetic.png',mimeType:'image/png',buffer:await p.locator(selector).screenshot()
    })));
    await choose('#docs .files button',images);
    await p.waitForSelector('#docs .page:nth-child(3)');
    const names = ['8-1.jpg','8-2.jpg'];
    assert.deepEqual(await p.locator('#docs .fileName').allTextContents(),names);
    await p.locator('#reasons input').first().uncheck();
    assert.deepEqual(await p.locator('#docs .fileName').allTextContents(),['7-1.jpg','7-2.jpg']);
    await p.locator('#reasons input').first().check();
    await download('save');
    const jpg = await zip('zip'), agent = await zip('saveZip'), combined = await zip('caseZip');
    const html = 'DadForm-Current.html';
    assert.deepEqual(Object.keys(jpg),names);
    assert.deepEqual(Object.keys(combined),[html,...names]);
    assert.deepEqual(Object.keys(agent),['case.json',...names.map(n=>'numbered/'+n)]);
    assert.notDeepEqual(jpg[names[0]],jpg[names[1]]);
    for (const n of names) {
      assert.deepEqual(jpg[n],combined[n]); assert.deepEqual(jpg[n],agent['numbered/'+n]);
    }
    for (const n of Object.keys(combined)) fs.writeFileSync(path.join(folder,n),combined[n]);
    await go(path.join(folder,html));
    assert.ok(await p.isHidden('#workspace')); assert.ok(await p.isVisible('#snapshot'));
    assert.equal(await p.textContent('#history-data'),'[]');
    await copy();
    await p.getByRole('button',{name:'کپی مسیر'}).last().click();
    await p.waitForFunction(async n=>(await navigator.clipboard.readText())===n,path.join(folder,names[1]));
    await p.locator('#snapshot .fileName').first().click();
    assert.equal(await download('downloadImage',false),names[0]);
    assert.deepEqual(fs.readFileSync(path.join(folder,names[0])),Buffer.from(jpg[names[0]]));
    await p.click('#imageDialog .close');
    await p.emulateMedia({media:'print'});
    assert.ok(await p.isHidden('#snapshot .page >> nth=0'));
    assert.equal(await p.locator('#snapshot button:visible').count(),0);
    await p.emulateMedia({media:'screen'});
    // Substitute only the native picker. Use real FileSystemHandles in the browser sandbox.
    // Chromium disallows origin-private storage under file://. Intercept a loopback
    // origin entirely in memory, without a server or network access.
    const op = await browser.newPage();
    op.setDefaultTimeout(8000);
    op.on('pageerror',e=>errors.push(e.message));
    await op.route('**/*',r=>r.request().isNavigationRequest() ?
      r.fulfill({body:Buffer.from(combined[html]),contentType:'text/html; charset=utf-8'}) : r.abort());
    await op.goto('http://localhost/'+html);
    await op.evaluate(async html=>{
      const dir=await navigator.storage.getDirectory();
      await dir.getFileHandle(html,{create:true});
      window.showDirectoryPicker=async()=>dir;
    },html);
    const extract = async () => {
      await op.getByRole('button',{name:'ذخیرهٔ پیوست‌ها'}).click();
      await op.waitForFunction(()=>!document.querySelector('main').inert);
      return op.innerText('#status');
    };
    assert.match(await extract(),/۲ تصویر ذخیره شد/);
    for (const n of names) {
      const bytes=await op.evaluate(async n=>{
        const file=await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile();
        return [...new Uint8Array(await file.arrayBuffer())];
      },n);
      assert.deepEqual(bytes,[...jpg[n]]);
    }
    assert.match(await extract(),/۲ تصویر از قبل/);
    await op.evaluate(async()=>{
      const dir=await navigator.storage.getDirectory();
      await dir.removeEntry('8-1.jpg');
      const w=await (await dir.getFileHandle('8-2.jpg')).createWritable();
      await w.write('original'); await w.close();
    });
    assert.match(await extract(),/هم‌نام/);
    assert.equal(await op.evaluate(async()=>{
      const dir=await navigator.storage.getDirectory();
      if (await dir.getFileHandle('8-1.jpg').catch(()=>null)) return 'partial';
      return (await (await dir.getFileHandle('8-2.jpg')).getFile()).text();
    }),'original');
    await op.close();
    await p.bringToFront();
    // Legacy agent ZIP import must preserve the same page order and stable keys.
    const d=await p.evaluate(()=>DadForm.read());
    const old={'case.json':agent['case.json']};
    d.docs[0].files.forEach((k,i)=>{old['files/'+k+'.jpg']=jpg[names[i]];});
    await p.click('#inMenu summary');
    await choose('#loadJson',{name:'old.zip',mimeType:'application/zip',buffer:Buffer.from(zipSync(old,{level:0}))});
    await p.waitForSelector('#workspace');
    assert.deepEqual(await p.evaluate(()=>DadForm.read()),d);
    assert.deepEqual(await zip('zip'),jpg);
    await p.getByRole('button',{name:'کپی مسیر'}).first().click();
    await p.waitForFunction(async()=>await navigator.clipboard.readText()==='8-1.jpg');
    assert.deepEqual(errors,[]);
    console.log('Exports, clipboard and numbered attachment writes OK');
  } finally {await browser.close(); fs.rmSync(folder,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
