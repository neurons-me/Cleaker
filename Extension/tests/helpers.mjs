// Shared by the browser and e2e tests: build the extension into a temp dir, serve test sites, load the unpacked
// extension in Playwright's Chromium (new headless supports extensions), talk to it as a page would.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROTOCOL = 'cleaker-ext/1';
export const SHOTS = process.env.CLEAKER_EXT_SHOTS || '';

export const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  s.on('error', reject);
});

export function buildExtension(testHosts = []) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cleaker-ext-build-'));
  execFileSync(process.execPath, [path.join(HERE, 'scripts/build.mjs')], {
    cwd: HERE, env: { ...process.env, CLEAKER_EXT_OUT: out, CLEAKER_EXT_TEST_HOSTS: testHosts.join(',') }, stdio: 'pipe',
  });
  return out;
}

/** A plain site on localhost:<port>. */
export async function startSite(label, host = 'localhost') {
  const port = await freePort();
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end('<!doctype html><title>' + label + '</title><h1>' + label + '</h1>');
  });
  await new Promise((r, j) => { server.once('error', j); server.listen(port, host, r); });
  return { origin: 'http://' + (host.includes(':') ? '[' + host + ']' : host) + ':' + port, close: () => new Promise((r) => { server.close(r); server.closeAllConnections?.(); }) };
}

export async function launch(extDir) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cleaker-ext-profile-'));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium', headless: true, viewport: { width: 1100, height: 800 },
    args: ['--disable-extensions-except=' + extDir, '--load-extension=' + extDir],
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  return { ctx, sw, id, close: async () => { await ctx.close(); fs.rmSync(userDataDir, { recursive: true, force: true }); } };
}

/** A page's message to the extension (externally_connectable). { none: true } = no answer at all. */
/** True when the answer is the presence answer and nothing else: installed, version, protocol (no tier, no identity, no cleaked). */
export function presenceOnly(d) {
  const r = d?.r;
  return !!r && JSON.stringify(Object.keys(r).sort()) === JSON.stringify(['installed', 'protocol', 'type', 'version']) &&
    r.installed === true && r.protocol === PROTOCOL && r.type === 'detected' && typeof r.version === 'string' && r.version.length > 0;
}

export async function ask(page, id, message) {
  return page.evaluate(([id, message]) => new Promise((resolve) => {
    const t = setTimeout(() => resolve({ none: true, timeout: true }), 4000);
    try {
      chrome.runtime.sendMessage(id, message, (r) => {
        clearTimeout(t);
        const err = chrome.runtime.lastError?.message || null;
        resolve(r === undefined ? { none: true, err } : { r });
      });
    } catch (e) { clearTimeout(t); resolve({ none: true, err: String(e.message || e) }); }
  }), [id, message]);
}

/** The panel, as a page of its own. It reads the site in front of it from the browser's active tab; opened as a tab it shows
 *  the site that was active before it (the test opens the site first, then the panel, then re-focuses the site). */
export async function openPanel(ctx, id) {
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 760 });
  await panel.goto('chrome-extension://' + id + '/panel.html');
  await panel.waitForSelector('#qr');
  return panel;
}

export const ui = (panel, message) => panel.evaluate((m) => chrome.runtime.sendMessage(m), message);

/** Test-only shortcut for tests with no monad: the extension's public state as a finished sign-in leaves it (no secret). */
export async function seedIdentity(sw, { root, handle, deviceId, transport }) {
  await sw.evaluate(async ([root, handle, deviceId, transport]) => {
    await chrome.storage.local.set({ config: { root, transport: transport || 'https://' + root, deviceId, identity: { handle, namespace: handle + '.' + root, identityHash: 'test-identity', signedInAt: Date.now() } } });
  }, [root, handle, deviceId, transport || null]);
}

/** The site slug, written independently of src/site.ts: dots as __DOT__, a port as __COLON__<port>, an http origin prefixed __HTTP__. */
export function slugOf(origin) {
  const u = new URL(origin);
  return (u.protocol === 'http:' ? '__HTTP__' : '') + u.hostname.split('.').join('__DOT__') + (u.port ? '__COLON__' + u.port : '');
}

/** Test-only (no monad): the grant a cleak while signed in leaves on the connection. */
export async function seedSiteGrant(sw, origin, grant) {
  await sw.evaluate(async ([origin, grant]) => {
    const { connections } = await chrome.storage.local.get('connections');
    await chrome.storage.local.set({ connections: connections.map((c) => (c.origin === origin ? { ...c, grant } : c)) });
  }, [origin, grant]);
}

/** Opens the QR (the door) and returns the panel's text of the perimeter-free controls. */
export async function openDoor(panel) {
  if ((await panel.getAttribute('#qr', 'aria-label')) !== 'Shrink .me QR') await panel.click('#qr');
  await panel.waitForSelector('[data-cover-door]');
}

/** Types a username and secret into the panel the way a person does: push the QR, username, Enter, secret, ".me" (or Claim). */
export async function signIn(panel, handle, secret, { claim = false } = {}) {
  await openDoor(panel);
  await panel.fill('input[aria-label="Username"]', handle);
  await panel.press('input[aria-label="Username"]', 'Enter');
  await panel.waitForSelector('input[aria-label="Secret"]');
  await panel.fill('input[aria-label="Secret"]', secret);
  await panel.click(claim ? '#claim' : '#enter');
}

/** Cleaks the site the panel is showing (the active tab), through the panel's own "Cleak <host>" line. */
export async function cleak(panel, host, secret) {
  await openDoor(panel);
  await panel.click('#cleak');
  if (secret !== undefined) { await panel.fill('#site-secret', secret); await panel.click('#site-go'); }
  await panel.waitForSelector('#uncleak', { timeout: 20000 });
  const text = await panel.textContent('#uncleak');
  if (host && !text.includes(host)) throw new Error('cleaked the wrong site: ' + text);
}

/** Uncleaks the site in front; signed in with a grant, the secret is asked for again (it revokes the grant first). */
export async function uncleak(panel, secret) {
  await openDoor(panel);
  await panel.click('#uncleak');
  if (secret !== undefined) { await panel.fill('#site-secret', secret); await panel.click('#site-go'); }
  await panel.waitForSelector('#cleak', { timeout: 20000 });
}

export function verifyEd25519(rawB64url, message, signatureB64) {
  const key = crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: rawB64url }, format: 'jwk' });
  return crypto.verify(null, Buffer.from(message), key, Buffer.from(signatureB64, 'base64'));
}

export function stableJson(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableJson).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableJson(v[k])).join(',') + '}';
}

/** Requests a write as a page, approves it in the extension's own window, returns { pending, window }. */
export async function requestWrite(ctx, page, id, write) {
  const windowP = ctx.waitForEvent('page', { predicate: (p) => p.url().includes('/approve.html'), timeout: 8000 });
  const res = await ask(page, id, { protocol: PROTOCOL, type: 'requestWrite', write });
  const win = res.r?.type === 'pending' ? await windowP : null;
  if (win) await win.waitForSelector('#approve-btn');
  return { res, win };
}

let failures = 0;
const results = [];
export function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) });
  if (!ok) failures++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail && !ok ? '  -- ' + detail : ''));
}
export function summary(label) {
  console.log('\n' + label + ': ' + (results.length - failures) + '/' + results.length + ' passed');
  return failures;
}
