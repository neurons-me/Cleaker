// The service worker: the only place that talks to pages, holds approvals and reaches the signer.
import { writeFields } from './canonical';
import { approve, collectResult, createApproval, getApproval, reject } from './approvals';
import { parseConnection, readConfig, writeConfig, defaultTransport } from './config';
import { signIn, writeAsOwner } from './identity';
import { addConnection, findConnection, listConnections, removeConnection, setRevealIdentity, setSiteGrant } from './connections';
import { GRANT_TTL_MS, pathAllowed, siteGrantId, siteGrantRecord, siteSlug } from './site';
import { chromeKV } from './kv';
import { originOf, patternFor, scriptIdFor, senderOrigin } from './origins';
import { EXTENSION_VERSION, PROTOCOL, validatePageMessage } from './protocol';
import { findDaemon } from './signer/daemonSigner';
import { extensionSigner } from './signer/extensionSigner';
import type { ExecutorSigner } from './signer/types';

const local = chromeKV(chrome.storage.local);
const session = chromeKV(chrome.storage.session);
const tier2 = extensionSigner();

/** The best signer available. Phase 1: the daemon is never found, so tier 2. */
async function signer(): Promise<ExecutorSigner> {
  return (await findDaemon()) ?? tier2;
}

chrome.runtime.onInstalled.addListener(() => { tier2.publicKeyRaw().catch(() => {}); });
chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: false }).catch(() => {});

// The person removed the site from Chrome's own settings: the connection goes with it.
chrome.permissions.onRemoved.addListener(async (p: { origins?: string[] }) => {
  for (const pattern of p.origins || []) {
    const origin = originOf(pattern.replace(/\/\*$/, '/'));
    if (origin) await dropConnection(origin);
  }
});

// ── page -> extension ────────────────────────────────────────────────────────────────────────────────────────────────
async function handlePage(raw: unknown, sender: { origin?: string; url?: string }): Promise<unknown | undefined> {
  const origin = senderOrigin(sender); // the browser's word, never the message's (Agent-Protocol.md R2)
  const connection = await findConnection(local, origin);
  if (origin && !connection) { // not cleaked: say nothing, except that the extension is here (a well-formed detect only)
    const probe = validatePageMessage(raw);
    return probe.ok && probe.value.type === 'detect' ? presenceAnswer() : undefined;
  }
  if (!origin || !connection) return undefined;
  const v = validatePageMessage(raw);
  if (!v.ok) return { protocol: PROTOCOL, type: 'error', error: v.error };
  const msg = v.value;
  const s = await signer();
  const pub = await s.publicKeyRaw();
  const config = await readConfig(local, pub);
  if (msg.type === 'detect') {
    return {
      protocol: PROTOCOL, type: 'detected', installed: true, version: EXTENSION_VERSION, tier: s.tier, cleaked: true,
      ...(connection.revealIdentity && config.identity ? { identity: { executorPublicKey: pub, grantId: connection.grant?.id ?? null, namespace: config.identity.namespace } } : {}),
    };
  }
  if (msg.type === 'requestWrite') {
    if (!config.identity) return { protocol: PROTOCOL, type: 'error', error: 'NOT_SIGNED_IN' };
    if (msg.write.namespace !== config.identity.namespace) return { protocol: PROTOCOL, type: 'error', error: 'NAMESPACE_NOT_GRANTED' };
    // This site's own grant, and only its node: anything else is refused here, before a window is shown or a byte is signed.
    const grant = connection.grant;
    if (!grant || grant.namespace !== config.identity.namespace || Date.now() >= grant.expiresAt) return { protocol: PROTOCOL, type: 'error', error: 'SITE_NOT_GRANTED' };
    if (!pathAllowed(msg.write.expression, grant.slug)) return { protocol: PROTOCOL, type: 'error', error: 'PATH_NOT_ALLOWED' };
    const a = await createApproval(session, { origin, fields: writeFields(msg.write, grant.id), now: Date.now() });
    await chrome.windows.create({ url: chrome.runtime.getURL('approve.html#' + a.requestId), type: 'popup', width: 440, height: 640, focused: true });
    return { protocol: PROTOCOL, type: 'pending', requestId: a.requestId, expiresAt: a.expiresAt };
  }
  const r = await collectResult(session, msg.requestId, origin, Date.now());
  // Another origin's request reads exactly like a request that does not exist.
  return r ? { protocol: PROTOCOL, type: 'result', requestId: msg.requestId, ...r } : { protocol: PROTOCOL, type: 'error', error: 'UNKNOWN_REQUEST' };
}

// The cleaked origins, kept in memory so a site that is NOT cleaked is answered synchronously with nothing at all (the
// listener returns false: no response, no data). Only before the first load is a silent empty reply possible.
let cleaked: Set<string> | null = null;
const loadCleaked = () => listConnections(local).then((l) => { cleaked = new Set(l.map((c) => c.origin)); });
loadCleaked();
chrome.storage.onChanged.addListener((changes: Record<string, unknown>, area: string) => { if (area === 'local' && 'connections' in changes) loadCleaked(); });

/** What ANY listed origin (externally_connectable: cleaker.me, neurons.me, localhost, 127.0.0.1) may learn: that the extension is here. */
const presenceAnswer = () => ({ protocol: PROTOCOL, type: 'detected', installed: true, version: EXTENSION_VERSION });

function answerPage(m: unknown, sender: any, sendResponse: (r?: unknown) => void): boolean {
  const origin = senderOrigin(sender);
  if (cleaked && (!origin || !cleaked.has(origin))) {
    // Not cleaked: only presence (installed, version, protocol) -- no tier, no identity, no grant, nothing about the person --
    // and only for a well-formed detect. Every other message from an uncleaked origin stays unanswered.
    const v = validatePageMessage(m);
    if (origin && v.ok && v.value.type === 'detect') { sendResponse(presenceAnswer()); return false; }
    return false;
  }
  handlePage(m, sender).then((r) => sendResponse(r), () => sendResponse());
  return true;
}

chrome.runtime.onMessageExternal.addListener((m: unknown, sender: any, sendResponse: (r?: unknown) => void) => answerPage(m, sender, sendResponse));

// ── extension pages (panel, popup, approval window) and the content-script bridge ────────────────────────────────────
const isExtensionPage = (sender: any) => sender?.id === chrome.runtime.id && sender?.origin === new URL(chrome.runtime.getURL('')).origin;

async function dropConnection(origin: string) {
  try { await chrome.scripting.unregisterContentScripts({ ids: [scriptIdFor(origin)] }); } catch { /* not registered */ }
  let permissionRemoved = false;
  try { permissionRemoved = await chrome.permissions.remove({ origins: [patternFor(origin)] }); } catch { /* required in a test build */ }
  await removeConnection(local, origin);
  return { permissionRemoved };
}

let busy = false;
const SECRET_FREE = (e: unknown) => String((e as Error)?.message || e).slice(0, 200);

/** Registers the mark's content script for the origin and adds the connection (the permission is already held). */
async function activate(origin: string) {
  const pattern = patternFor(origin);
  const id = scriptIdFor(origin);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  const script = { id, matches: [pattern], js: ['content.js'], runAt: 'document_idle', allFrames: false, persistAcrossSessions: true };
  if (existing.length) await chrome.scripting.updateContentScripts([script]); else await chrome.scripting.registerContentScripts([script]);
  return addConnection(local, origin, Date.now());
}

async function handleUi(m: any): Promise<unknown> {
  const s = await signer();
  const pub = await s.publicKeyRaw();
  switch (m?.type) {
    case 'ui:state': {
      const config = await readConfig(local, pub);
      const { identity } = config;
      // What the panel draws, nothing technical: where it is connected, who (public) it signed in as, which sites are cleaked
      // and whether each one holds a live grant.
      const sites = (await listConnections(local)).map((c) => ({ origin: c.origin, granted: Boolean(c.grant && identity && c.grant.namespace === identity.namespace && Date.now() < c.grant.expiresAt) }));
      return { ok: true, root: config.root, transport: config.transport, identity: identity ? { handle: identity.handle, namespace: identity.namespace } : null, sites, executorPublicKey: pub, version: EXTENSION_VERSION };
    }
    case 'ui:connect': {
      // Where the extension is connected: the QR's namespace (cleaker.me by default, namespace.me, ...). Another one signs out.
      const c = parseConnection(m.connection);
      if (!c) return { ok: false, error: 'INVALID_NAMESPACE' };
      const cur = await readConfig(local, pub);
      const transport = c.transport ?? defaultTransport(c.root);
      const same = cur.root === c.root && cur.transport === transport;
      await writeConfig(local, { ...cur, root: c.root, transport, identity: same ? cur.identity : null });
      return { ok: true };
    }
    case 'ui:signIn': {
      // The person typed their username and secret into the extension's own panel. The secret is used inside signIn and goes no
      // further: only the public identity comes back and is stored. Signing in writes no grant.
      if (busy) return { ok: false, error: 'BUSY' };
      const cur = await readConfig(local, pub);
      if (!(await chrome.permissions.contains({ origins: [cur.transport + '/*'] }))) return { ok: false, error: 'PERMISSION_NEEDED', origin: cur.transport };
      busy = true;
      try {
        const identity = await signIn({ handle: String(m.handle || ''), secret: String(m.secret || ''), claim: m.claim === true, root: cur.root, transport: cur.transport });
        await writeConfig(local, { ...cur, identity });
        return { ok: true, identity: { handle: identity.handle, namespace: identity.namespace } };
      } catch (e) {
        return { ok: false, error: SECRET_FREE(e) };
      } finally { busy = false; }
    }
    case 'ui:signOut': {
      const cur = await readConfig(local, pub);
      await writeConfig(local, { ...cur, identity: null });
      return { ok: true };
    }
    case 'ui:cleak': {
      // Called by the panel right after chrome.permissions.request() on the person's click. Signed in: the secret is asked for
      // again, and the extension writes nodeGrants.<device-id>-<slug> = { executorPublicKey, nodePath: "apps.<slug>", operations:
      // ["write"], expiresAt: now + 30 days } signed with the claim key. Signed out: the site is cleaked (the mark), with no grant.
      const origin = originOf(m.origin);
      if (!origin || origin !== m.origin) return { ok: false, error: 'INVALID_ORIGIN' };
      if (!(await chrome.permissions.contains({ origins: [patternFor(origin)] }))) return { ok: false, error: 'PERMISSION_NOT_GRANTED' };
      if (busy) return { ok: false, error: 'BUSY' };
      busy = true;
      try {
        const cur = await readConfig(local, pub);
        let grant = null;
        if (cur.identity) {
          const slug = siteSlug(origin);
          const id = siteGrantId(cur.deviceId, origin);
          if (!slug || !id) return { ok: false, error: 'INVALID_ORIGIN' };
          const expiresAt = Date.now() + GRANT_TTL_MS;
          try {
            await writeAsOwner({ root: cur.root, transport: cur.transport, handle: cur.identity.handle, secret: String(m.secret || ''), claim: false }, 'nodeGrants.' + id, siteGrantRecord(pub, origin, slug, expiresAt));
          } catch (e) { return { ok: false, error: SECRET_FREE(e) }; }
          grant = { id, slug, nodePath: 'apps.' + slug, expiresAt, namespace: cur.identity.namespace };
        }
        await activate(origin);
        await setSiteGrant(local, origin, grant);
        return { ok: true, granted: Boolean(grant) };
      } finally { busy = false; }
    }
    case 'ui:uncleak': {
      // A site with a grant is uncleaked by REVOKING the grant first (the owner's signature again: the secret is asked for again);
      // if that fails nothing changes. force: uncleak here only; the grant then stays on the monad until its expiresAt.
      const origin = originOf(m.origin);
      if (!origin) return { ok: false, error: 'INVALID_ORIGIN' };
      if (busy) return { ok: false, error: 'BUSY' };
      busy = true;
      try {
        const conn = await findConnection(local, origin);
        const cur = await readConfig(local, pub);
        let revoked = false;
        if (conn?.grant && cur.identity && conn.grant.namespace === cur.identity.namespace && Date.now() < conn.grant.expiresAt && m.force !== true) {
          const record = { ...siteGrantRecord(pub, origin, conn.grant.slug, conn.grant.expiresAt), revokedAt: Date.now() };
          try {
            await writeAsOwner({ root: cur.root, transport: cur.transport, handle: cur.identity.handle, secret: String(m.secret || ''), claim: false }, 'nodeGrants.' + conn.grant.id, record);
          } catch (e) { return { ok: false, error: SECRET_FREE(e) }; }
          revoked = true;
        }
        const r = await dropConnection(origin);
        return { ok: true, revoked, ...r, connections: await listConnections(local) };
      } finally { busy = false; }
    }
    case 'ui:setReveal': {
      const origin = originOf(m.origin);
      if (!origin) return { ok: false, error: 'INVALID_ORIGIN' };
      return { ok: true, connections: await setRevealIdentity(local, origin, m.reveal === true) };
    }
    case 'ui:approval': {
      const a = typeof m.requestId === 'string' ? await getApproval(session, m.requestId) : null;
      if (!a) return { ok: false, error: 'NOT_FOUND' };
      const { body: _body, ...view } = a; // the window never needs a signature
      return { ok: true, approval: view };
    }
    case 'ui:approve': {
      const r = await approve(session, String(m.requestId || ''), { payloadHash: String(m.payloadHash || ''), nonce: String(m.nonce || '') }, Date.now(), (p) => s.signCanonicalWrite(p));
      return r;
    }
    case 'ui:reject':
      return { ok: await reject(session, String(m.requestId || '')) };
    default:
      return { ok: false, error: 'UNKNOWN' };
  }
}

chrome.runtime.onMessage.addListener((m: any, sender: any, sendResponse: (r?: unknown) => void) => {
  if (isExtensionPage(sender)) {
    handleUi(m).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e?.message || e) }));
    return true;
  }
  // The content script relays a page's message from a cleaked site; the origin is still the browser's (sender.origin).
  if (sender?.tab && m && m.bridge === PROTOCOL && sender.frameId === 0) return answerPage(m.message, sender, sendResponse);
  return false;
});
