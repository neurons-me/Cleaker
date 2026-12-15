// The .GUI page asks for the cleaker extension and offers to install it when it is not there.
//   PREVIEW_URL=http://127.0.0.1:8772/ node tests/browser/gui-detect.browser.test.mjs
// (a) plain Chromium, no extension: the QR.me panel shows "Instalar cleaker"; clicking opens the install URL.
// (b) Chromium with the unpacked extension: the page detects it and the action is not there.
// Screenshots go to ~/gro48-shots/{no-extension,with-extension}.png.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { buildExtension, check, launch, summary } from '../helpers.mjs';

const URL_ = process.env.PREVIEW_URL || 'http://127.0.0.1:8772/';
const INSTALL = process.env.INSTALL_URL || 'https://github.com/neurons-me/Cleaker/tree/main/Extension';
const SHOTS = path.join(os.homedir(), 'gro48-shots');
fs.mkdirSync(SHOTS, { recursive: true });

async function openQr(page) {
  await page.goto(URL_, { waitUntil: 'networkidle' });
  const trigger = page.locator('button[data-cleaker-qr]').first();
  await trigger.waitFor({ timeout: 20000 });
  await trigger.click();
  await page.waitForSelector('[data-cleaker-qr-menu]', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(1500); // the detector's answer (or its timeout) and the panel's motion
}
const offline = async (ctx) => { await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>install page</title>' })); };

let exitCode = 0;
const builds = [];
try {
  // (a) no extension
  {
    const browser = await chromium.launch({ channel: 'chromium', headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
    await offline(ctx);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await openQr(page);
    const link = page.locator('[data-cleaker-install]');
    check('(a) no extension: "Instalar cleaker" is in the QR.me panel', (await link.count()) === 1 && (await link.textContent()).trim() === 'Instalar cleaker');
    check('(a) it links to the install URL, in a new tab, no opener', (await link.getAttribute('href')) === INSTALL && (await link.getAttribute('target')) === '_blank' && /noopener/.test((await link.getAttribute('rel')) || ''), await link.getAttribute('href'));
    await page.screenshot({ path: path.join(SHOTS, 'no-extension.png') });
    const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 10000 }), link.click()]);
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    check('(a) clicking it opens the install URL', popup.url() === INSTALL, popup.url());
    check('(a) no page errors from the detector', errors.length === 0, errors.join(' | '));
    await browser.close();
  }
  // (b) with the unpacked extension (the normal build: the page's origin is in externally_connectable, it is NOT cleaked)
  {
    const dir = buildExtension();
    builds.push(dir);
    const ext = await launch(dir);
    try {
      await offline(ext.ctx);
      const page = await ext.ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      await openQr(page);
      const detected = await page.evaluate((id) => new Promise((resolve) => chrome.runtime.sendMessage(id, { protocol: 'cleaker-ext/1', type: 'detect' }, (r) => resolve(r))), ext.id);
      check('(b) the page is answered with presence only (not cleaked: no tier, no identity)', detected?.installed === true && !('identity' in detected) && !('tier' in detected) && !('cleaked' in detected), JSON.stringify(detected));
      check('(b) with the extension: no "Instalar cleaker"', (await page.locator('[data-cleaker-install]').count()) === 0 && !(await page.evaluate(() => document.body.innerText)).includes('Instalar cleaker'));
      await page.screenshot({ path: path.join(SHOTS, 'with-extension.png') });
      check('(b) no page errors from the detector', errors.length === 0, errors.join(' | '));
    } finally { await ext.close(); }
  }
} catch (e) { console.error(e); exitCode = 1; } finally { for (const b of builds) fs.rmSync(b, { recursive: true, force: true }); }
const failed = summary('gui detect (browser)');
process.exit(failed || exitCode ? 1 : 0);

