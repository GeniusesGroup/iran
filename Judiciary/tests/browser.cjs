const { chromium } = require(process.env.PW_MODULE || 'playwright-core');
const path = require('path'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os');
const { pathToFileURL } = require('url');
(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dadtest-'));
  console.log(out);
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME,
    args: ['--no-sandbox'],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1270, height: 1250 } }),
      errors = [];
    p.setDefaultTimeout(6000);
    p.on('pageerror', (e) => {
      errors.push(e);
      console.log(e);
    });
    p.on('console', (x) => {
      if (['error', 'warning'].includes(x.type())) console.log(x.text().slice(0, 320));
    });
    p.on('dialog', (d) => d.accept());
    await p.goto(pathToFileURL(path.resolve(__dirname, '../Petition-Form.html')).href);
    await p.waitForFunction(() => !!window.DadForm);
    await p.screenshot({ path: out + '/blank.png', fullPage: true });
    const download = async (id, name) => {
      if (id !== 'commitVersion') await p.click('#outMenu summary');
      const d = p.waitForEvent('download');
      await p.click('#' + id);
      await (await d).saveAs(out + '/' + name);
    };
    const add = async (selector, files) => {
      if (selector === '#loadJson') await p.click('#inMenu summary');
      const f = p.waitForEvent('filechooser');
      await p.locator(selector).first().click();
      await (await f).setFiles(files);
    };
    await p.fill('#court', 'مرجع نمونه');
    await p.click('#addPerson');
    await p.getByRole('button', { name: 'وکیل حقوقی', exact: true }).click();
    await p.locator('#people tr').nth(2).locator('textarea').first().fill('مؤسسه آزمایشی');
    await p.click('#addPerson');
    await p.getByRole('button', { name: 'خواهان حقوقی', exact: true }).click();
    assert.equal(await p.locator('#people tr:nth-child(2) td:first-child').textContent(), '۲');
    await p.locator('#docs textarea').fill('مدرک نمونه');
    await p.fill('#text', 'استناد آزمایشی: ');
    await p.selectOption('#ref', 'd1');
    await p.locator('#reasons input').first().uncheck();
    assert.match(await p.innerText('#text'), /ردیف ۷/);
    await p.evaluate(() => {
      const x = document.createTreeWalker(document.querySelector('#text'), NodeFilter.SHOW_TEXT, {
        acceptNode: n => n.data.includes('استناد') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
      }).nextNode();
      const s = getSelection();
      s.setBaseAndExtent(x, 0, x, 6);
    });
    await p.click('[data-cmd=bold]');
    await p.click('#bigger');
    await p.click('#gear');
    await p.click('#tabList');
    await p.fill('#catalog', 'عنوان یک\nعنوان دو');
    await p.click('#applyList');
    assert.equal(await p.locator('#titles option').count(), 2);
    if (process.argv[2]) {
      await add('#docs .files button', process.argv.slice(2));
      await p.waitForFunction(() => !document.querySelector('main').inert, null, { timeout: 50000 });
      console.log(await p.innerText('#status'));
      assert.ok(await p.locator('#docs .page').count());
      await download('zip', 'jpg.zip');
    }
    const d = await p.evaluate(() => DadForm.read());
    console.log(d.body);
    assert.ok(d.body.includes('[[d1]]'));
    await download('save', 'case.html');
    await p.goto(pathToFileURL(out + '/case.html').href);
    await p.waitForFunction(() => !!window.DadForm);
    assert.ok(await p.isVisible('#snapshot'));
    assert.ok(await p.isVisible('#snapshot b'));
    assert.deepEqual(await p.evaluate(() => DadForm.read()), d);
    await p.pdf({ path: out + '/print.pdf', format: 'A4' });
    await download('saveZip', 'agent.zip');
    await p.click('#gear');
    await p.click('#editMode');
    assert.ok(await p.isVisible('#text'));
    await p.click('#addDoc');
    await p.locator('#docs tr').first().locator('.act button').click();
    assert.ok(await p.isVisible('#text .missing'));
    await p.click('#copy');
    assert.match(await p.innerText('#status'), /قرمز/);
    await add('#loadJson', {
      name: 'case.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...d, body: '<script>alert(0)</script> [[r2]]' })),
    });
    await p.waitForFunction(() => document.querySelector('#text').innerText.includes('alert'));
    assert.equal(await p.locator('#text script').count(), 0);
    await download('save', 'twice.html');
    await p.goto(pathToFileURL(out + '/twice.html').href);
    assert.match(await p.innerText('#snapshot'), /alert/);
    await add('#loadJson', out + '/agent.zip');
    await p.waitForSelector('#workspace');
    assert.deepEqual(await p.evaluate(() => DadForm.read()), d);
    assert.equal(await p.locator('#docs .page').count(), d.docs[0].files.length);
    assert.deepEqual(errors, []);
    console.log('OK');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
