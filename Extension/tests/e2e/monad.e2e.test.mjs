// End to end against a DISPOSABLE TS monad (temp state, free port, killed afterwards; never dev-env, never a real
// monad). The person signs in in the panel (the QR's ".me" door: username + secret): the extension derives the identity and forgets
// the secret; it writes NO grant. Cleaking a site (secret asked again) makes the extension write nodeGrants.<device-id>-<slug> scoped
// to apps.<slug> with an expiresAt; a page write under it is approved in the extension's window and accepted by the monad; anything
// outside apps.<slug> is refused (by the extension, and by the monad); uncleak revokes the grant.
//
//   node tests/e2e/monad.e2e.test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { HERE, PROTOCOL, ask, presenceOnly, buildExtension, check, cleak, launch, openDoor, openPanel, requestWrite, signIn, stableJson, startSite, summary, ui } from '../helpers.mjs';

// E2E_EXTERNAL_MONAD=http://localhost:7400 E2E_ROOT=localhost runs the same flow against the dev-env monad (loopback only, never
// the real cleaker.me): a NEW random test user is claimed there, with a random secret that is never printed or saved.
const EXTERNAL = process.env.E2E_EXTERNAL_MONAD || '';
if (EXTERNAL && !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(EXTERNAL)) throw new Error('refusing: E2E_EXTERNAL_MONAD must be a loopback origin');
const ROOT = process.env.E2E_ROOT || 'e2e.local';
const OWNER = EXTERNAL ? 'extprobe' + crypto.randomBytes(4).toString('hex') : 'owner';
const NS = OWNER + '.' + ROOT;
const SECRET = EXTERNAL ? crypto.randomBytes(18).toString('base64url') : 'disposable-owner-secret-7f3a';
const ALL_THIS = path.resolve(HERE, '../../..');
const ME_LIB = path.join(os.homedir(), '.get/dev/lib/this.me/dist/me.es.js'); // the this.me 5.1.0 dev-env uses (a library, no state)
const me = await import(pathToFileURL(ME_LIB).href);
const { deriveCompoundSeed } = await import(pathToFileURL(path.join(ALL_THIS, 'packages/GUI/Typescript/dist/cleaker/index.js')).href);

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cleaker-ext-e2e-'));
let child = null;
let exitCode = 0;

async function startMonad() {
  child = spawn(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(path.join(ALL_THIS, 'dev-env/me-loader.mjs')).href, path.join(HERE, 'tests/e2e/disposableMonad.mts')], {
    cwd: HERE,
    env: { ...process.env, E2E_BASE: base, E2E_ROOT: ROOT, HOME: path.join(base, 'home'), DEV_ENV_LIB: path.join(os.homedir(), '.get/dev/lib'),
      ME_STATE_DIR: path.join(base, 'monad', 'me-state'), MONAD_NETGET_DISABLED: '1', NETGET_DATA_DIR: path.join(base, 'netget') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('monad did not start: ' + err.slice(-2000))), 60000);
    child.stdout.on('data', (d) => { const m = String(d).match(/READY (http:\/\/\S+)/); if (m) { clearTimeout(t); resolve(m[1]); } });
    child.on('exit', (c) => reject(new Error('monad exited ' + c + ': ' + err.slice(-2000))));
  });
}

const post = async (origin, body, ns = NS) => {
  const res = await fetch(origin + '/', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-host': ns }, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const head = async (origin) => (await (await fetch(origin + '/api/v1/write-head?namespace=' + encodeURIComponent(NS), { headers: { 'x-forwarded-host': NS } })).json()).expectedHeadHash;
const read = async (origin, p) => (await (await fetch(origin + '/' + p.split('.').join('/'), { headers: { 'x-forwarded-host': NS, accept: 'application/json' } })).json().catch(() => null))?.target?.value;

/** The owner's own key, for what only the owner may do (revoking). The extension never has it. */
async function ownerWriter(origin, secret) {
  const { privateKey } = await me.importEd25519SigningKey(await me.deriveBranchProofSeed(deriveCompoundSeed(OWNER, secret), OWNER));
  return {
    async write(expression, value) {
      const fields = { operation: 'write', expression, value, namespace: NS, expectedHeadHash: await head(origin) };
      const signedPayload = me.normalizeProofMessage(fields);
      return post(origin, { ...fields, signedPayload, signature: await me.signEd25519Proof(privateKey, signedPayload) });
    },
  };
}

async function waitFor(fn, ms = 20000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 150)); }
}

const site = await startSite('site A');
let ext = null;
let build = null;
try {
  const monad = EXTERNAL || await startMonad();
  check(EXTERNAL ? 'dev-env monad answers (read-only probe)' : 'disposable monad up (temp state, free port)', EXTERNAL ? (await fetch(monad + '/', { headers: { accept: 'application/json' } })).ok : /^http:\/\/127\.0\.0\.1:\d+$/.test(monad), monad);

  build = buildExtension([site.origin, monad]);
  ext = await launch(build);
  const pageA = await ext.ctx.newPage();
  await pageA.goto(site.origin + '/');
  const panel = await openPanel(ext.ctx, ext.id);
  panel.on('pageerror', (e) => console.log('panel pageerror:', String(e).slice(0, 300)));
  const unconnected = await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: NS, expression: 'x', value: 1, expectedHeadHash: 'h' } });
  check('before anything: the page is not cleaked, so it is not even answered', unconnected.none === true);

  // Connected namespace: where the QR is connected (cleaker.me by default; here the disposable monad).
  const st0 = await ui(panel, { type: 'ui:state' });
  check('connected to cleaker.me by default, signed out', st0.root === 'cleaker.me' && st0.identity === null, JSON.stringify(st0));
  const c = await ui(panel, { type: 'ui:connect', connection: ROOT + ' @ ' + monad });
  check('connect to another namespace (e2e.local @ the disposable monad)', c.ok === true);
  await pageA.bringToFront();
  await panel.waitForFunction((r) => document.body.innerText.includes(r), ROOT);
  const label = await panel.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  check('the QR shows the namespace and the site in front: "e2e.local @ localhost:<port>"', label.includes(ROOT) && label.includes('@') && label.includes(new URL(site.origin).host), label);

  // a wrong secret on a name nobody claimed: nothing is written, nothing is stored
  await signIn(panel, OWNER, 'wrong', {});
  const errText = await panel.waitForSelector('#error', { timeout: 20000 }).then((e) => e.textContent()).catch(() => null);
  check('sign-in of a name that does not exist shows an error and signs nothing in', !!errText && (await ui(panel, { type: 'ui:state' })).identity === null, String(errText));

  // Register (Claim) in the panel: the extension derives the identity, claims, and forgets the secret. It writes NO grant.
  await panel.fill('input[aria-label="Secret"]', SECRET);
  await panel.click('#claim');
  const signed = await waitFor(async () => (await ui(panel, { type: 'ui:state' })).identity);
  check('claim in the panel: signed in as <handle>.<root>', signed?.namespace === NS && signed?.handle === OWNER, JSON.stringify(signed) + ' ' + (signed ? '' : String(await panel.locator('#error').textContent({ timeout: 2000 }).catch(() => 'no #error'))));
  const state = await ui(panel, { type: 'ui:state' });
  const pub = state.executorPublicKey;
  const DEVICE = 'cleaker-ext-' + pub.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toLowerCase();
  const SLUG = '__HTTP__localhost__COLON__' + new URL(site.origin).port; // the site's origin as one segment, dots as __DOT__
  const NODE = 'apps.' + SLUG;
  const GRANT = DEVICE + '-' + SLUG;
  const branch = await read(monad, 'nodeGrants');
  check('signing in writes no grant at all (a stolen key has no power until a site is cleaked)', !branch || Object.keys(branch).length === 0, JSON.stringify(branch));
  await panel.waitForFunction((n) => document.body.innerText.includes(n), OWNER + '.' + ROOT);
  check('after sign-in the QR shows the identity (<handle>.<root>)', (await panel.evaluate(() => document.body.innerText)).includes(NS));

  // the secret and the seed are gone: not in storage, not in IndexedDB, not in what the UI keeps
  const seed = deriveCompoundSeed(OWNER, SECRET);
  const dumpAll = () => ext.sw.evaluate(async () => {
    const out = { local: JSON.stringify(await chrome.storage.local.get(null)), session: JSON.stringify(await chrome.storage.session.get(null)), idb: [] };
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((res, rej) => { const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      for (const store of [...db.objectStoreNames]) {
        const rows = await new Promise((res) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result); });
        out.idb.push(JSON.stringify(rows.map((x) => { try { return JSON.stringify(x); } catch { return String(x); } })));
      }
    }
    return out;
  });
  const noSecret = async () => {
    const d = await dumpAll();
    const everything = d.local + d.session + d.idb.join('');
    const p = await panel.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, body: document.documentElement.outerHTML }));
    return { stored: !everything.includes(SECRET) && !everything.includes(seed) && !everything.includes(seed.replace(/^0x/, '')), panel: !p.includes(SECRET) && !p.includes(seed.replace(/^0x/, '')), local: d.local };
  };
  const afterSignIn = await noSecret();
  check('no secret and no seed persisted after sign-in (storage.local, storage.session, IndexedDB, the panel)', afterSignIn.stored && afterSignIn.panel);
  check('only the public identity is kept: handle, namespace, identity hash',
    JSON.stringify(Object.keys(JSON.parse(afterSignIn.local).config.identity).sort()) === JSON.stringify(['handle', 'identityHash', 'namespace', 'signedInAt']));

  // Sign out, sign in again through the normal door (not Claim): it works, and still writes nothing.
  await openDoor(panel);
  await panel.click('#signout');
  await waitFor(async () => (await ui(panel, { type: 'ui:state' })).identity === null);
  await panel.waitForFunction(() => document.querySelector('#qr')?.getAttribute('aria-label') === 'Expand .me QR'); // the door closes with the sign-out
  check('sign out clears the identity', (await ui(panel, { type: 'ui:state' })).identity === null);
  check('signed out and a non-cleaked site: presence only, no identity', presenceOnly(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' })));
  await signIn(panel, OWNER, SECRET, {});
  const again = await waitFor(async () => (await ui(panel, { type: 'ui:state' })).identity);
  check('sign-in with username + secret (no Claim) signs in again', again?.namespace === NS, JSON.stringify(again));
  const branch2 = await read(monad, 'nodeGrants');
  check('... and still no grant', !branch2 || Object.keys(branch2).length === 0, JSON.stringify(branch2));

  // Cleak the site in front. Signed in, the secret is asked for again (through the same Secret entry) and used once.
  await pageA.bringToFront();
  await panel.waitForFunction((h) => document.body.innerText.includes(h), new URL(site.origin).host);
  await openDoor(panel);
  await panel.click('#cleak');
  await panel.fill('#site-secret', 'not-the-secret');
  await panel.click('#site-go');
  const cleakErr = await panel.waitForSelector('#note', { timeout: 20000 }).then((e) => e.textContent()).catch(() => null);
  check('cleak with a wrong secret: refused, nothing written, the site is not cleaked',
    !!cleakErr && (await ui(panel, { type: 'ui:state' })).sites.length === 0 && !(await read(monad, 'nodeGrants.' + GRANT)), String(cleakErr));
  await panel.click('#site-cancel');
  const T0 = Date.now();
  await cleak(panel, new URL(site.origin).host, SECRET);
  const grant = await waitFor(async () => read(monad, 'nodeGrants.' + GRANT));
  check('cleak (signed in) writes nodeGrants.<device-id>-<slug> = scoped to apps.<slug>, write only, expiring in 30 days',
    grant?.executorPublicKey === pub && grant?.nodePath === NODE && JSON.stringify(grant?.operations) === '["write"]' && !grant?.revokedAt &&
    Math.abs(grant?.expiresAt - (T0 + 30 * 86400000)) < 120000, JSON.stringify(grant));
  check('the grant is not the whole tree', grant?.nodePath !== '' && grant?.nodePath.startsWith('apps.'));
  const afterCleak = await noSecret();
  check('the secret asked again for the cleak is not kept either', afterCleak.stored && afterCleak.panel);
  await pageA.reload();

  const execId = 'executor:' + crypto.createHash('sha256').update(pub).digest('base64url').slice(0, 22);
  // Every extension write must be in the monad's ledger as signed under nodeGrants.<id>.
  async function ledger(pathExpr, grantId = GRANT) {
    const log = await (await fetch(monad + '/?limit=40', { headers: { 'x-forwarded-host': NS, accept: 'application/json' } })).json();
    const b = (log.blocks || []).find((x) => x.path === pathExpr);
    return { ok: b?.attribution === 'signed' && b?.signedBy?.grant === 'nodeGrants.' + grantId && b?.signedBy?.verified === true && b?.authorIdentityHash === execId, b };
  }
  async function pageWrite(expression, value) {
    const write = { namespace: NS, expression, value, expectedHeadHash: await head(monad) };
    const { res, win } = await requestWrite(ext.ctx, pageA, ext.id, write);
    if (!win) return { res, write };
    await win.click('#approve-btn');
    await win.waitForEvent('close', { timeout: 5000 }).catch(() => null);
    const got = await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'result', requestId: res.r.requestId });
    return { res, write, body: got.r?.body };
  }

  const w1 = await pageWrite(NODE + '.fromExtension', { msg: 'hola desde la extension', n: 1 });
  check('the page asks; the extension opens its approval window', w1.res.r?.type === 'pending', JSON.stringify(w1.res));
  check('the page receives the signed body (the site\'s grant id inside the signed payload)', !!w1.body && JSON.parse(w1.body.signedPayload).grantId === GRANT);
  const a1 = await post(monad, w1.body);
  check('the monad accepts the approved write to apps.<slug>.fromExtension under the site\'s grant', a1.status === 200, JSON.stringify(a1));
  check('the value is in the owner\'s tree', JSON.stringify(await read(monad, NODE + '.fromExtension')) === JSON.stringify(w1.write.value));
  const l1 = await ledger(NODE + '.fromExtension');
  check('ledger: signed under nodeGrants.' + GRANT + ' (attribution signed, signedBy.grant, verified, executor id)', l1.ok, JSON.stringify(l1.b));
  const replay = await post(monad, w1.body);
  check('replaying the same signed body is refused (bound to the chain head)', replay.status !== 200, JSON.stringify(replay));

  // The extension refuses, before showing a window or signing, anything outside apps.<slug> (and what is reserved).
  for (const [expr, err] of [['notes.outside', 'PATH_NOT_ALLOWED'], ['apps', 'PATH_NOT_ALLOWED'], ['apps.some__DOT__other__DOT__site.x', 'PATH_NOT_ALLOWED'], [NODE + 'X', 'PATH_NOT_ALLOWED'], ['nodeGrants.x', 'RESERVED_PATH']]) {
    const r = await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: { namespace: NS, expression: expr, value: 1, expectedHeadHash: await head(monad) } });
    check('the extension refuses a page asking for ' + expr.replace(SLUG, '<slug>') + ' (' + err + ')', r.r?.error === err, JSON.stringify(r));
  }

  // A compromised extension: signs with its own key directly (no approval). The MONAD refuses what the grant does not cover.
  const signAsExtension = (payload) => ext.sw.evaluate(async (p) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('cleaker-ext', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const rec = await new Promise((res) => { const r = db.transaction('keys').objectStore('keys').get('executor'); r.onsuccess = () => res(r.result); });
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, rec.privateKey, new TextEncoder().encode(p)));
    let bin = ''; for (const b of sig) bin += String.fromCharCode(b); return btoa(bin);
  }, payload);
  const execWrite = async (expression, value, grantId = GRANT) => {
    const fields = { operation: 'write', expression, value, namespace: NS, expectedHeadHash: await head(monad), grantId };
    const signedPayload = stableJson(fields);
    return post(monad, { ...fields, signedPayload, signature: await signAsExtension(signedPayload) });
  };
  for (const outside of ['notes.outside', 'profile.name', 'apps', 'apps.some__DOT__other__DOT__site.x', NODE + 'X']) {
    const r = await execWrite(outside, 'x');
    check('the monad refuses an executor-signed write outside apps.<slug>: ' + outside.replace(SLUG, '<slug>') + ' (' + (r.json?.error || r.status) + ')', r.status === 403 && r.json?.error === 'NOT_GRANTED', JSON.stringify(r));
  }
  const inside = await execWrite(NODE + '.deep.er', 'ok');
  check('... while a direct write inside apps.<slug> is accepted (the key is the grant\'s)', inside.status === 200, JSON.stringify(inside));
  check('ledger: that one is signed under the grant too', (await ledger(NODE + '.deep.er')).ok);
  for (const target of ['nodeGrants.' + GRANT, 'nodeGrants.another', 'keys.encryption.x', 'keychain.x']) {
    const value = target.startsWith('nodeGrants') ? { ...grant, nodePath: '', label: 'escalated' } : 'x';
    const r = await execWrite(target, value);
    check('even a valid executor signature cannot write ' + target + ' (' + (r.json?.error || r.status) + ')', r.status === 403 && (r.json?.error === 'GRANT_RESERVED_PATH' || (target.startsWith('keychain') && r.json?.error === 'KEYCHAIN_PATH_REQUIRES_KEYCHAIN_API')), JSON.stringify(r));
  }

  // Expiry. The owner (not the extension) creates a grant that is ALREADY expired; the monad refuses a write under it.
  const owner = await ownerWriter(monad, SECRET);
  const dead = await owner.write('nodeGrants.expired-test', { executorPublicKey: pub, nodePath: 'apps.elsewhere', operations: ['write'], expiresAt: Date.now() - 60000 });
  check('(setup) the owner creates a grant whose expiresAt is already in the past', dead.status === 200, JSON.stringify(dead));
  const deadWrite = await execWrite('apps.elsewhere.x', 1, 'expired-test');
  check('a write under a grant that has already expired is refused (GRANT_NOT_FOUND)', deadWrite.status === 403 && deadWrite.json?.error === 'GRANT_NOT_FOUND', JSON.stringify(deadWrite));
  // ... and the site's own grant, pushed into the past by the owner, stops working in the same way, then comes back when renewed
  const past = await owner.write('nodeGrants.' + GRANT, { ...grant, expiresAt: Date.now() - 1000 });
  const pastWrite = await execWrite(NODE + '.afterExpiry', 1);
  check('the site\'s grant, once its expiresAt passed, is refused too', past.status === 200 && pastWrite.status === 403 && pastWrite.json?.error === 'GRANT_NOT_FOUND', JSON.stringify(pastWrite));
  const renewed = await owner.write('nodeGrants.' + GRANT, grant);
  const w2 = await pageWrite(NODE + '.second', { n: 2 });
  const a2 = await post(monad, w2.body);
  check('renewed, an approved page write is accepted again', renewed.status === 200 && a2.status === 200, JSON.stringify(a2));
  check('ledger: signed under the grant', (await ledger(NODE + '.second')).ok);

  // Signed out, the extension signs nothing.
  await ui(panel, { type: 'ui:signOut' });
  const signedOutAsk = await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'requestWrite', write: w2.write });
  check('signed out: a cleaked page asking for a write gets NOT_SIGNED_IN, no approval window', signedOutAsk.r?.error === 'NOT_SIGNED_IN');
  await signIn(panel, OWNER, SECRET, {});
  await waitFor(async () => (await ui(panel, { type: 'ui:state' })).identity);
  check('signed in again, the site is still granted (the grant is kept with the site)', (await ui(panel, { type: 'ui:state' })).sites.some((s) => s.origin === site.origin && s.granted));

  // Uncleak revokes the site's grant: the owner's signature again, so the secret again.
  await pageA.bringToFront();
  await panel.waitForFunction((h) => document.body.innerText.includes(h), new URL(site.origin).host);
  await openDoor(panel);
  await panel.click('#uncleak');
  await panel.fill('#site-secret', 'not-the-secret');
  await panel.click('#site-go');
  const unErr = await panel.waitForSelector('#note', { timeout: 20000 }).then((e) => e.textContent()).catch(() => null);
  const stillThere = await read(monad, 'nodeGrants.' + GRANT);
  check('uncleak with a wrong secret: refused, the grant is not revoked and the site stays cleaked',
    !!unErr && !stillThere?.revokedAt && (await ui(panel, { type: 'ui:state' })).sites.some((s) => s.origin === site.origin), String(unErr));
  await panel.fill('#site-secret', SECRET);
  await panel.click('#site-go');
  await panel.waitForSelector('#cleak', { timeout: 20000 });
  const revoked = await waitFor(async () => (await read(monad, 'nodeGrants.' + GRANT))?.revokedAt);
  check('uncleak (with the secret) revokes the site\'s grant on the monad: revokedAt is set', !!revoked);
  check('and removes the site locally (no mark, no connection)', (await ui(panel, { type: 'ui:state' })).sites.length === 0 && (await ext.sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).length === 0);
  const afterUn = await noSecret();
  check('the secret asked again for the uncleak is not kept either', afterUn.stored && afterUn.panel);
  const revokedWrite = await execWrite(NODE + '.afterRevoke', 1);
  check('a write after the revocation is refused by the monad (GRANT_NOT_FOUND)', revokedWrite.status === 403 && revokedWrite.json?.error === 'GRANT_NOT_FOUND', JSON.stringify(revokedWrite));
  await pageA.reload();
  check('and the page is back to presence only', presenceOnly(await ask(pageA, ext.id, { protocol: PROTOCOL, type: 'detect' })));
} catch (e) {
  console.error(e);
  exitCode = 1;
} finally {
  if (ext) await ext.close();
  await site.close();
  if (child && child.exitCode === null) { child.kill('SIGTERM'); await new Promise((r) => { child.once('exit', r); setTimeout(() => { try { child.kill('SIGKILL'); } catch {} r(); }, 3000); }); }
  if (build) fs.rmSync(build, { recursive: true, force: true });
  fs.rmSync(base, { recursive: true, force: true });
}
const failed = summary('extension + disposable monad (e2e)');
process.exit(failed || exitCode ? 1 : 0);
