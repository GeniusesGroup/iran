// Offline, synthetic data only: two independent time zones, a shared ancestor and a conflict.
const { chromium } = require(process.env.PW_MODULE || 'playwright-core');
const path = require('path'), fs = require('fs'), os = require('os');
const { pathToFileURL } = require('url');
const assert = require('node:assert/strict');
(async () => {
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'dad-branch-'));
  console.log(out);
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true,args:['--no-sandbox']});
  const errors=[], requests=[];
  const html=path.resolve(__dirname,'../Petition-Form.html');
  const open=async (file,timezoneId='Asia/Tehran')=>{
    const p=await browser.newPage({timezoneId,viewport:{width:1240,height:1050}});
    p.setDefaultTimeout(6500);
    p.on('pageerror',e=>{errors.push(e);console.error(e);});
    p.on('dialog',d=>{if(d.type()==='alert') {console.error(d.message());errors.push(d.message());} return d.accept();});
    p.on('request',r=>{if(/^https?:/.test(r.url())) requests.push(r.url());});
    await p.goto(pathToFileURL(file).href);await p.waitForFunction(()=>!!window.DadForm);
    return p;
  };
  const download=async(p,button,name)=>{
    const ev=p.waitForEvent('download');await p.click('#'+button);const file=path.join(out,name+'.html');
    await (await ev).saveAs(file);return file;
  };
  const save=async(p,name)=>{
    await p.click('#outMenu summary');await p.click('#saveVersion');await p.fill('#author',name);await p.fill('#note','نسخه '+name);
    return download(p,'commitVersion',name);
  };
  async function choose(p,selector,file) {
    const f=p.waitForEvent('filechooser');await p.locator(selector).first().click();await (await f).setFiles(file);
  }
  const log=p=>p.evaluate(()=>JSON.parse(document.querySelector('#history-data').textContent));
  async function historyPage(p) {
    assert.ok(await p.isHidden('#historyPanel'));
    await p.click('#sectionMenu summary');
    await p.click('#sectionLinks [data-route=history]');
    assert.ok(await p.isHidden('#formPage'));
    assert.ok(await p.isVisible('#historyPanel'));
  }
  const read=p=>p.evaluate(()=>DadForm.read());
  try {
    const start=await open(html);
    await start.click('#gear');await start.click('#tabHelp');
    assert.ok(await start.isVisible('#helpPane'));
    assert.ok(await start.isHidden('#casePane'));
    await start.keyboard.press('Escape');
    await start.fill('#court','پایه');await start.fill('#text','متن اولیه');
    await start.fill('#docs textarea','مدرک اول');
    const png=await start.locator('.brand').screenshot();
    await choose(start,'#docs .files button',{name:'sample.png',mimeType:'image/png',buffer:png});
    await start.waitForSelector('#docs .page');
    const root=await save(start,'base');
    await start.close();
    const p=await open(root),q=await open(root,'America/New_York');
    await p.click('#preview');await q.click('#preview');
    await p.fill('#court','دادگاه الف');await p.selectOption('#stage','تجدیدنظر');
    await p.locator('#claims input').first().fill('اصلاح عنوان');
    await p.locator('#docs .page button').last().click();
    await q.fill('#court','دادگاه ب');await q.fill('#text','تغییر <script>test</script>');
    await q.fill('#claims textarea','توضیح همکار');
    await q.click('#addPerson');await q.getByRole('button',{name:'وکیل حقیقی',exact:true}).click();
    await q.locator('#people tr').last().locator('textarea').first().fill('نمونه');
    const A=await save(p,'A'), B=await save(q,'B');
    await Promise.all([p.close(),q.close()]);
    const a=await open(A);
    assert.equal((await log(a)).length,2);
    assert.match(await a.innerText('#snapshot h1'),/تجدیدنظر/);
    const original=await read(a);
    // Import only data: arbitrary scripts added to an external HTML must not run or propagate.
    fs.appendFileSync(B,'<script>window.unsafeMarker=123</script>');
    await historyPage(a);
    await choose(a,'#merge',B);await a.waitForSelector('#changes .change');
    assert.equal(await a.evaluate(()=>window.unsafeMarker),undefined);
    assert.equal(await a.locator('#rightRev option').count(),3);
    assert.ok(await a.isDisabled('#applyMerge'));
    await a.click('#cancelReview');assert.deepEqual(await read(a),original);
    assert.equal(await a.locator('#log .entry').count(),2);
    await a.click('#diff');await choose(a,'#chooseBranch',B);
    await a.waitForFunction(()=>document.querySelectorAll('#rightRev option').length===3);
    const choices=a.locator('#changes select');
    assert.equal(await choices.evaluateAll(xs=>xs.filter(x=>!x.value).length),1);
    await a.getByRole('combobox',{name:'دادگاه',exact:true}).selectOption('B');
    await a.screenshot({path:path.join(out,'diff.png')});
    const merged=await download(a,'applyMerge','merged');
    await a.close();
    assert.ok(!fs.readFileSync(merged,'utf8').includes('unsafeMarker'));
    const m=await open(merged), history=await log(m), result=await read(m);
    assert.equal(history.length,4);assert.equal(history[1].offset,210);
    assert.equal(history[2].zone,'America/New_York');assert.ok([-240,-300].includes(history[2].offset));
    assert.deepEqual(history[3].parents,[history[1].id,history[2].id]);
    assert.equal(result.court,'دادگاه ب');assert.equal(result.stage,'تجدیدنظر');
    assert.equal(result.body,'تغییر <script>test</script>');
    assert.equal(result.people.length,3);assert.equal(result.claims[0].title,'اصلاح عنوان');
    assert.equal(result.claims[0].detail,'توضیح همکار');assert.deepEqual(result.docs[0].files,[]);
    assert.equal(await m.locator('#snapshot script').count(),0);
    assert.equal(await m.evaluate(()=>Object.keys(JSON.parse(document.querySelector('#assets').textContent)).length),1);
    await historyPage(m);
    await m.screenshot({path:path.join(out,'log.png'),fullPage:true});
    await m.emulateMedia({media:'print'});assert.ok(await m.isHidden('#historyPanel'));
    await m.emulateMedia({media:'screen'});
    await m.click('#outMenu summary');const clean=await download(m,'cleanCopy','clean');
    const c=await open(clean);assert.deepEqual(await log(c),[]);assert.deepEqual(await read(c),result);
    assert.equal(await c.textContent('#assets'),'{}');
    assert.ok(!fs.readFileSync(clean,'utf8').includes('دادگاه الف'));
    await m.click('#diff');await m.selectOption('#rightRev',history[0].id);await m.click('#takeB');
    const restored=await open(await download(m,'applyMerge','restored'));
    assert.deepEqual(await read(restored),history[0].data);
    assert.equal((await log(restored)).length,5);
    assert.deepEqual(await restored.evaluate(()=>DadForm.check().missingFiles),[]);
    await restored.click('#preview');await restored.waitForSelector('#docs .page');
    const legacy=structuredClone(result);
    for (const key of ['formType','stage','province','county']) delete legacy[key];
    for (const row of [...legacy.people,...legacy.claims]) delete row.id;
    await c.click('#inMenu summary');
    await choose(c,'#loadJson',{name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
    await c.waitForSelector('#workspace');
    const migrated=await read(c);
    assert.equal(migrated.formType,'دادخواست');
    assert.equal(migrated.stage,'بدوی');
    for (const row of [...migrated.people,...migrated.claims]) assert.match(row.id,/^x[a-f0-9]{32}$/);
    const reopened=await open(await save(c,'migrated'));
    assert.deepEqual(await read(reopened),migrated);
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('History OK');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
