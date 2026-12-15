// The cleaker extension in a real Chromium, loaded unpacked (Playwright launchPersistentContext, new headless).
//
//   node tests/browser/extension.browser.test.mjs        (from modules/cleaker/Extension; nothing outside temp dirs)
//
// Two builds:
//   1. the NORMAL build: no host access at install, nothing registered, and a cleak asks Chrome for exactly one origin.
//   2. a TEST build that declares two test origins as host_permissions, because Chrome's permission prompt cannot be
//      clicked by automation; with the permission already held, chrome.permissions.request() resolves without a prompt
//      and the rest of the cleak (content script, connection, messaging, approvals, signing) runs for real.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROTOCOL, SHOTS, ask, presenceOnly, buildExtension, check, cleak, launch, openDoor, openPanel, requestWrite, seedIdentity, seedSiteGrant, slugOf, stableJson, startSite, summary, ui, verifyEd25519 } from '../helpers.mjs';

const NS = 'owner.test.local';
const DEVICE = 'ext-test';
let GRANT = null; // site A's grant id: <device>-<slug>, set once A is cleaked
// every file an entry reaches through static imports (the build splits shared code into chunks)
function reach(dir, entry) {
  const seen = new Set(); const todo = [entry];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\b[^'"\n]*?['"](\.[^'"]+\.js)['"]/g)) todo.push(path.normalize(path.join(path.dirname(f), m[1])));
  }
  return [...seen];
}
const REACT = /__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED|ReactCurrentDispatcher|react\.element|createRoot\(|emotion-cache|MuiBox-root/;
const siteA = await startSite('site A (cleaked)');
const siteB = await startSite('site B (cleaked too)');
const siteC = await startSite('site C (never cleaked)');
const builds = [];
let exitCode = 0;

try {
  // ── 1. normal build ────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const dir = buildExtension();
    builds.push(dir);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    check('manifest: no host_permissions, no static content_scripts', !manifest.host_permissions && !manifest.content_scripts);
    check('manifest: optional_host_permissions for http(s) only', JSON.stringify(manifest.optional_host_permissions) === JSON.stringify(['https://*/*', 'http://*/*']));
    for (const entry of ['sw.js', 'content.js', 'assets/approve.js']) {
      const files = reach(dir, entry);
      const hit = files.filter((f) => REACT.test(fs.readFileSync(path.join(dir, f), 'utf8')));
      check('React stays out of ' + entry + ' (and everything it imports: ' + files.length + ' file' + (files.length > 1 ? 's' : '') + ')', hit.length === 0, hit.join(', '));
    }
    const ext = await launch(dir);
    try {
      const perms = await ext.sw.evaluate(() => chrome.permissions.getAll());
      check('install: no host access', perms.origins.length === 0, JSON.stringify(perms));
      const scripts = await ext.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts());
      check('install: no content script registered', scripts.length === 0);
      check('install: pinned dev id', ext.id === 'kpekljmhlpcemeogdonopojgpkcmikfb', ext.id);

      const pageA = await ext.ctx.newPage();
      await pageA.goto(siteA.origin + '/some/page?q=1');
      const panel = await openPanel(ext.ctx, ext.id);
      await panel.evaluate(() => { window.__asked = []; chrome.permissions.request = (p) => { window.__asked.push(p); return Promise.resolve(false); }; });
      await pageA.bringToFront();
      await panel.waitForFunction((h) => document.body.innerText.includes(h), new URL(siteA.origin).host);
      await openDoor(panel);
      await panel.click('#cleak');
      await panel.waitForTimeout(300);
      const asked = await panel.evaluate(() => window.__asked);
      check('cleak (the line under the QR) asks Chrome for that one origin only', JSON.stringify(asked) === JSON.stringify([{ origins: [siteA.origin + '/*'] }]), JSON.stringify(asked));
      const status = await panel.textContent('#note');
      check('declined prompt: nothing changes', /Not allowed/.test(status) && (await ext.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).length === 0);
      const d = await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' });
      check('a site that is not cleaked gets only presence: installed, version, protocol', presenceOnly(d), JSON.stringify(d));
      // the listed origins (manifest externally_connectable) all get presence: 127.0.0.1 too; an origin that is not listed gets nothing from Chrome
      const loop = await startSite('loopback 127.0.0.1', '127.0.0.1');
      const pageL = await ext.ctx.newPage();
      await pageL.goto(loop.origin + '/');
      check('127.0.0.1 (any port) is listed: it gets only presence', presenceOnly(await ask(pageL, ext.id, { protocol: PROTOCOL, type: 'detect' })), loop.origin);
      let v6 = null;
      try { v6 = await startSite('ipv6 loopback, not listed', '::1'); } catch { /* no IPv6 loopback on this machine */ }
      if (v6) {
        const pageV6 = await ext.ctx.newPage();
        await pageV6.goto(v6.origin + '/');
        const unlisted = await ask(pageV6, ext.id, { protocol: PROTOCOL, type: 'detect' });
        check('an origin that is not listed (http://[::1]) is not answered at all', unlisted.none === true, JSON.stringify(unlisted));
        await pageV6.close(); await v6.close();
      }
      await pageL.close(); await loop.close();
    } finally { await ext.close(); }
  }

  // ── 2. test build: A and B cleakable without a prompt; C never ───────────────────────────────────────────────────────
  {
    const dir = buildExtension([siteA.origin, siteB.origin]);
    builds.push(dir);
    const ext = await launch(dir);
    const responses = [];
    const keep = (x) => { responses.push(x); return x; };
    try {
      const panel = await openPanel(ext.ctx, ext.id);
      // 1) a plain extension page (no site in front): the QR alone, connected to cleaker.me by default
      const st = await ui(panel, { type: 'ui:state' });
      check('connected to cleaker.me by default, signed out', st.root === 'cleaker.me' && st.identity === null);
      await panel.waitForTimeout(400);
      const only = await panel.evaluate(() => ({
        qr: document.querySelectorAll('[data-gui-component="QR.me"]').length,
        inputs: document.querySelectorAll('input, textarea, select').length,
        buttons: [...document.querySelectorAll('button')].length,
        technical: ['#connections', '#grant-record', '#executor-key', '#cfg-namespace', '#cfg-grant', '#tier'].filter((s) => document.querySelector(s)),
        text: document.body.innerText.replace(/\s+/g, ' ').trim(),
      }));
      check('collapsed panel = the QR.me only: one QR, no field, no button, nothing technical', only.qr === 1 && only.inputs === 0 && only.technical.length === 0 && only.buttons <= 1, JSON.stringify(only));
      check('its perimeter is the connected namespace, with no site: "cleaker.me"', /cleaker\.me/.test(only.text) && !/@/.test(only.text), only.text);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await panel.screenshot({ path: path.join(SHOTS, 'side-panel-a.png') }); }
      const popup = await ext.ctx.newPage();
      await popup.setViewportSize({ width: 320, height: 440 });
      await popup.goto('chrome-extension://' + ext.id + '/popup.html');
      await popup.waitForSelector('#qr');
      check('the popup is the same QR.me (one QR, nothing else)', (await popup.evaluate(() => document.querySelectorAll('[data-gui-component="QR.me"]').length + document.querySelectorAll('input').length)) === 1);
      await popup.close();

      // 2) a website in front, signed out: "cleaker.me @ <host>"
      const pageA = await ext.ctx.newPage();
      await pageA.goto(siteA.origin + '/');
      await pageA.bringToFront();
      await panel.waitForFunction((h) => document.body.innerText.includes(h), new URL(siteA.origin).host);
      const signedOutSite = await panel.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
      check('on a website the QR reads "cleaker.me @ <host>"', signedOutSite.includes('cleaker.me @ ' + new URL(siteA.origin).host), signedOutSite);
      if (SHOTS) await panel.screenshot({ path: path.join(SHOTS, 'side-panel-b.png') });
      // 3) push the QR: the Username opens (then the Secret), as on the cover
      await panel.click('#qr');
      await panel.fill('input[aria-label="Username"]', 'ana');
      await panel.press('input[aria-label="Username"]', 'Enter');
      await panel.waitForSelector('input[aria-label="Secret"]');
      const door = await panel.evaluate(() => ({ labels: [...document.querySelectorAll('input')].map((i) => i.getAttribute('aria-label')), text: document.body.innerText.replace(/\s+/g, ' ') }));
      check('pushing the QR opens Username, then Secret, with Claim · Recover Account', JSON.stringify(door.labels) === '["Username","Secret"]' && /Claim/.test(door.text) && /Recover Account/.test(door.text), JSON.stringify(door));
      if (SHOTS) await panel.screenshot({ path: path.join(SHOTS, 'side-panel-c.png') });
      await panel.fill('input[aria-label="Username"]', '');
      await panel.click('#qr');
      await panel.waitForSelector('[data-cover-door]', { state: 'detached' });

      // no monad here: the public state a finished sign-in leaves (e2e covers the sign-in itself)
      await seedIdentity(ext.sw, { root: 'test.local', handle: 'owner', deviceId: DEVICE });
      const state0 = await ui(panel, { type: 'ui:state' });
      check('the public identity is what is kept', state0.identity?.namespace === NS && !('secret' in state0) && !('seed' in state0), JSON.stringify(state0));
      const pub = state0.executorPublicKey;
      check('before the cleak: no mark, presence only', (await pageA.$('cleaker-mark')) === null && presenceOnly(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' })));
      await pageA.bringToFront();
      await panel.waitForFunction((n) => document.body.innerText.includes(n), 'owner.test.local');
      const withSite = await panel.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
      check('signed in, the QR reads "owner.test.local @ <host>"', withSite.includes('owner.test.local') && withSite.includes('@') && withSite.includes(new URL(siteA.origin).host), withSite);
      await ui(panel, { type: 'ui:signOut' }); // signed out a cleak writes no grant (signing it needs the secret and a monad: e2e)
      await panel.waitForFunction(() => !document.body.innerText.includes('owner.'));
      await cleak(panel, new URL(siteA.origin).host);
      const pageB0 = await ext.ctx.newPage();
      await pageB0.goto(siteB.origin + '/');
      await pageB0.bringToFront();
      await panel.waitForFunction((h) => document.body.innerText.includes(h), new URL(siteB.origin).host);
      await cleak(panel, new URL(siteB.origin).host);
      await pageB0.close();
      // back to signed in, with the grant a signed-in cleak of A would have left (e2e does the real write): apps.<slug of A>, 30 days
      await seedIdentity(ext.sw, { root: 'test.local', handle: 'owner', deviceId: DEVICE });
      const slugA = slugOf(siteA.origin);
      GRANT = DEVICE + '-' + slugA;
      const scripts = await ext.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts());
      check('cleak registers the mark for exactly those origins', scripts.length === 2 && scripts.every((s) => s.matches.length === 1) &&
        scripts.map((s) => s.matches[0]).sort().join() === [siteA.origin + '/*', siteB.origin + '/*'].sort().join(), JSON.stringify(scripts.map((s) => s.matches)));
      const conns = (await ui(panel, { type: 'ui:state' })).sites.map((s) => s.origin);
      check('the cleaked sites are exactly those two origins', conns.length === 2 && conns.includes(siteA.origin) && conns.includes(siteB.origin));

      await pageA.reload();
      await pageA.waitForSelector('cleaker-mark', { state: 'attached', timeout: 5000 }).catch(() => null);
      check('the mark is injected on the cleaked site', (await pageA.$('cleaker-mark')) !== null);
      const markText = await pageA.evaluate(() => document.querySelector('cleaker-mark')?.shadowRoot ?? 'closed');
      check('the mark is a closed shadow root (the page cannot read into it)', markText === 'closed');
      const pageC = await ext.ctx.newPage();
      await pageC.goto(siteC.origin + '/');
      await pageC.waitForTimeout(500);
      check('no mark on a site that is not cleaked', (await pageC.$('cleaker-mark')) === null);
      check('a site that is not cleaked gets only presence: installed, version, protocol', presenceOnly(await ask(pageC, ext.id, { protocol: PROTOCOL, type: 'detect' })));
      check('...and nothing else: a write request from it is not answered', (await ask(pageC, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: 'x', expression: 'apps.x', value: 1, expectedHeadHash: null } })).none === true);
      check('...and a malformed detect is not answered', (await ask(pageC, ext.id, { protocol: PROTOCOL, type: 'detect', extra: 1 })).none === true);

      const det = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' }));
      check('detect on a cleaked site: installed, tier, no identity', det.r?.type === 'detected' && det.r.cleaked === true && det.r.tier === 'extension' && !('identity' in det.r), JSON.stringify(det));
      const bridged = keep(await pageA.evaluate(() => new Promise((resolve) => {
        window.addEventListener('message', (e) => { if (e.data?.direction === 'from-extension' && e.data.id === 'b1') resolve(e.data.response); });
        window.postMessage({ protocol: 'cleaker-ext/1', direction: 'to-extension', id: 'b1', message: { protocol: 'cleaker-ext/1', type: 'detect' } }, location.origin);
        setTimeout(() => resolve(null), 3000);
      })));
      check('the content-script bridge answers the same (origin from the browser)', bridged?.type === 'detected' && !('identity' in bridged));
      await ui(panel, { type: 'ui:setReveal', origin: siteA.origin, reveal: true });
      const det2 = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' }));
      check('identity only once the person shows it to that site', det2.r?.identity?.executorPublicKey === pub && det2.r.identity.namespace === NS);
      await ui(panel, { type: 'ui:setReveal', origin: siteA.origin, reveal: false });

      const forged = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', origin: siteB.origin, write: { namespace: NS, expression: 'notes.x', value: 1, expectedHeadHash: 'h' } }));
      check('a message that names its own origin is refused', forged.r?.error === 'INVALID_MESSAGE');
      const generic = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'sign', bytes: 'aGVsbG8=' }));
      check('no generic signing', generic.r?.error === 'INVALID_MESSAGE');
      const uiFromPage = keep(await ask(pageA, ext.id, { type: 'ui:approve', requestId: 'x'.repeat(24), payloadHash: 'x', nonce: 'x' }));
      check('a page cannot reach the approval controls', uiFromPage.r?.error === 'INVALID_MESSAGE');
      const reserved = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: NS, expression: 'nodeGrants.mine', value: {}, expectedHeadHash: 'h' } }));
      check('nodeGrants.* / keys.* / keychain.* refused before anything is shown', reserved.r?.error === 'RESERVED_PATH');
      const otherNs = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: 'someone.else.local', expression: 'notes.x', value: 1, expectedHeadHash: 'h' } }));
      check('a namespace the extension is not granted on is refused', otherNs.r?.error === 'NAMESPACE_NOT_GRANTED');

      // ── scoped grants: one per site, limited to apps.<slug>, with an expiry ──────────────────────────────────────────────
      const reqA = (expression, ns = NS) => ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: ns, expression, value: 1, expectedHeadHash: 'h' } });
      const node = 'apps.' + slugA;
      check('the slug writes every dot as __DOT__ (localhost:<port> -> __HTTP__localhost__COLON__<port>)', slugA === '__HTTP__localhost__COLON__' + new URL(siteA.origin).port);
      check('signed in, but cleaked while signed out: this site has no grant, so nothing is shown or signed', (await reqA(node + '.x')).r?.error === 'SITE_NOT_GRANTED');
      await seedSiteGrant(ext.sw, siteA.origin, { id: GRANT, slug: slugA, nodePath: node, expiresAt: Date.now() - 1000, namespace: NS });
      check('an expired grant is not used (refused before any window)', (await reqA(node + '.x')).r?.error === 'SITE_NOT_GRANTED');
      await seedSiteGrant(ext.sw, siteA.origin, { id: GRANT, slug: slugA, nodePath: node, expiresAt: Date.now() + 30 * 86400000, namespace: 'someone.else.local' });
      check('a grant of another identity is not used', (await reqA(node + '.x')).r?.error === 'SITE_NOT_GRANTED');
      await seedSiteGrant(ext.sw, siteA.origin, { id: GRANT, slug: slugA, nodePath: node, expiresAt: Date.now() + 30 * 86400000, namespace: NS });
      for (const outside of ['notes.x', 'apps', 'apps.' + slugOf(siteB.origin) + '.x', node + 'X', 'users.me', 'daemon.claims']) {
        check('a page of site A cannot write ' + outside + ' (only apps.<slug of A> and below)', (await reqA(outside)).r?.error === 'PATH_NOT_ALLOWED');
      }
      for (const odd of [node + '/x', node + '..x', node + '[x]', node + '.', 'Apps.' + slugA]) {
        const r = (await reqA(odd)).r?.error;
        check('a spelling of the path that is not a plain segment path is refused (' + odd.replace(slugA, '<slug>') + ')', r === 'INVALID_EXPRESSION' || r === 'PATH_NOT_ALLOWED', String(r));
      }
      const pageB = await ext.ctx.newPage();
      await pageB.goto(siteB.origin + '/');
      const fromBsite = (expression) => ask(pageB, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: NS, expression, value: 1, expectedHeadHash: 'h' } });
      check('site B (cleaked, no grant of its own) cannot write A\'s node, nor its own', (await fromBsite(node + '.x')).r?.error === 'SITE_NOT_GRANTED' && (await fromBsite('apps.' + slugOf(siteB.origin) + '.x')).r?.error === 'SITE_NOT_GRANTED');
      await pageB.close();

      // the write A asks for, and a second one (Y) it would like signed instead
      const X = { namespace: NS, expression: node + '.fromExtension', value: { msg: 'hola', n: 1 }, expectedHeadHash: 'head-1' };
      const Y = { namespace: NS, expression: node + '.fromExtension', value: { msg: 'something else', n: 2 }, expectedHeadHash: 'head-1' };
      const x = await requestWrite(ext.ctx, pageA, ext.id, X);
      keep(x.res);
      check('requestWrite -> pending + the extension\'s own approval window', x.res.r?.type === 'pending' && x.win !== null, JSON.stringify(x.res));
      const idX = x.res.r.requestId;
      const y = await requestWrite(ext.ctx, pageA, ext.id, Y);
      const idY = y.res.r?.requestId;

      const before = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'result', requestId: idX }));
      check('no signature without approval', before.r?.status === 'pending' && !before.r.body);
      const fromB = await ext.ctx.newPage();
      await fromB.goto(siteB.origin + '/');
      const stolen = await ask(fromB, ext.id, { protocol: PROTOCOL, type: 'result', requestId: idX });
      const unknown = await ask(fromB, ext.id, { protocol: PROTOCOL, type: 'result', requestId: 'Z'.repeat(24) });
      check('another (cleaked) origin cannot use A\'s request (it reads like an unknown id)', stolen.r?.error === 'UNKNOWN_REQUEST' && !stolen.r.body && JSON.stringify(stolen) === JSON.stringify(unknown), JSON.stringify(stolen));

      const shown = await x.win.evaluate(() => ({
        origin: document.querySelector('#approve-origin')?.textContent,
        ns: document.querySelector('#f-namespace')?.textContent,
        path: document.querySelector('#f-expression')?.textContent,
        value: document.querySelector('#f-value')?.textContent,
        grant: document.querySelector('#f-grant')?.textContent,
        payload: document.querySelector('#f-payload')?.textContent,
      }));
      const expectedPayload = stableJson({ operation: 'write', ...X, grantId: GRANT });
      check('the window shows the exact operation, from the canonical payload', shown.origin === siteA.origin && shown.ns === NS && shown.path === X.expression &&
        JSON.stringify(JSON.parse(shown.value)) === JSON.stringify(X.value) && shown.grant === 'nodeGrants.' + GRANT && shown.payload === expectedPayload, JSON.stringify(shown));
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await x.win.setViewportSize({ width: 440, height: 640 }); await x.win.screenshot({ path: path.join(SHOTS, 'approval-window.png') }); }
      await x.win.click('#approve-btn');
      await x.win.waitForEvent('close', { timeout: 5000 }).catch(() => null);

      const got = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'result', requestId: idX }));
      const body = got.r?.body;
      check('after approval: the signed body is delivered', got.r?.status === 'approved' && !!body);
      check('it signs exactly the approved payload (grantId inside)', body?.signedPayload === expectedPayload && verifyEd25519(pub, body.signedPayload, body.signature));
      check('the signature does not cover anything else (Y, or a changed value)',
        !verifyEd25519(pub, stableJson({ operation: 'write', ...Y, grantId: GRANT }), body.signature) &&
        !verifyEd25519(pub, stableJson({ ...JSON.parse(body.signedPayload), value: { msg: 'hola', n: 999 } }), body.signature));
      const yStill = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'result', requestId: idY }));
      check('approving X signs nothing for Y', yStill.r?.status === 'pending' && !yStill.r.body);
      if (y.win) { await y.win.click('#reject-btn'); await y.win.waitForEvent('close', { timeout: 3000 }).catch(() => null); }
      const yRejected = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'result', requestId: idY }));
      check('a rejected request gets no signature', yRejected.r?.status === 'rejected' && !yRejected.r.body);

      const again = keep(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'result', requestId: idX }));
      check('replay: the signature is delivered once', again.r?.status === 'consumed' && !again.r.body);
      const view = await ui(panel, { type: 'ui:approval', requestId: idX });
      const reapprove = await ui(panel, { type: 'ui:approve', requestId: idX, payloadHash: view.approval?.payloadHash, nonce: view.approval?.nonce });
      check('replay: an approval cannot be used twice', reapprove.ok === false && reapprove.error === 'ALREADY_DECIDED', JSON.stringify(reapprove));

      // key material
      const keyInfo = await ext.sw.evaluate(async () => {
        const db = await new Promise((res, rej) => { const r = indexedDB.open('cleaker-ext', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        const rec = await new Promise((res) => { const r = db.transaction('keys').objectStore('keys').get('executor'); r.onsuccess = () => res(r.result); });
        let exportable = true;
        try { await crypto.subtle.exportKey('pkcs8', rec.privateKey); } catch { exportable = false; }
        const local = JSON.stringify(await chrome.storage.local.get(null));
        const session = JSON.stringify(await chrome.storage.session.get(null));
        return { extractable: rec.privateKey.extractable, exportable, algo: rec.privateKey.algorithm.name, local, session };
      });
      check('the key is a non-extractable Ed25519 CryptoKey in IndexedDB', keyInfo.algo === 'Ed25519' && keyInfo.extractable === false && keyInfo.exportable === false);
      check('chrome.storage holds no private key material', !/privateKey|pkcs8|"d":/.test(keyInfo.local + keyInfo.session));
      const pageSaw = JSON.stringify(responses);
      check('no key material ever reached the page', !/privateKey|pkcs8|"d":|"jwk"/.test(pageSaw) && responses.length > 8);

      // uncleak
      const un = await ui(panel, { type: 'ui:uncleak', origin: siteA.origin, force: true }); // the revocation itself needs a monad: e2e
      const scriptsAfter = await ext.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts());
      check('uncleak: mark unregistered and connection gone', un.ok && scriptsAfter.length === 1 && scriptsAfter[0].matches[0] === siteB.origin + '/*' &&
        !un.connections.some((c) => c.origin === siteA.origin));
      check('uncleak: permissions.remove attempted (a test build\'s declared host cannot be removed)', un.permissionRemoved === false);
      await pageA.reload(); await pageA.waitForTimeout(500);
      check('after uncleak: no mark, presence only', (await pageA.$('cleaker-mark')) === null && presenceOnly(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' })));
    } finally { await ext.close(); }
  }
} catch (e) {
  console.error(e);
  exitCode = 1;
} finally {
  await Promise.all([siteA.close(), siteB.close(), siteC.close()]);
  for (const b of builds) fs.rmSync(b, { recursive: true, force: true });
}
const failed = summary('extension (browser)');
process.exit(failed || exitCode ? 1 : 0);
