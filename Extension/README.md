# cleaker · Extension (MV3) — phase 1, tier-2 custody

**Status: prototype, uncommitted (2026-12-13).** The cleaker browser extension: your `.me` in the browser. Sites you
*cleak* get signed writes you approved, never keys. Design: all.this `docs/AgentsInTheTree.md` §3a, GUI
`Identity-Custody-Contract.md` §11 and `Agent-Protocol.md` §12.

## What it does

- **Installs with no site access.** `optional_host_permissions` for http(s) only; no `host_permissions`, no static
  content scripts (the `tabs` permission only lets the panel read the active tab's address to draw `@ host`; it is never
  sent anywhere). **Cleak** (the quiet "Cleak <host>" line under the open QR, on your click) calls `chrome.permissions.request` for that one
  origin, then registers the cleakerMark content script for it. **Uncleak** unregisters it and calls
  `chrome.permissions.remove`. The connections are a list in `chrome.storage.local`.
- **Key (tier 2):** Ed25519, generated as a **non-extractable** WebCrypto `CryptoKey`, stored in the extension origin's
  IndexedDB. Only the public key leaves. It is an **executor key**, registered as **one grant per cleaked site**,
  `nodeGrants.<device-id>-<site-slug> = { executorPublicKey, nodePath: "apps.<site-slug>", operations: ["write"], expiresAt: now+30d }`
  (monad `claim/writeGrants.ts`; dots in the slug are `__DOT__`: `website.com` → `apps.website__DOT__com`; http and ports get
  `__HTTP__` / `__COLON__`; long slugs are cut and hashed to fit the 64-char grant id). **Signing in writes no grant.** Cleaking a
  site while signed in makes the extension write that site's grant itself, signed with the claim key, so the Secret is asked
  again for that one act (the seed is never kept). A page's write is accepted only under its own site's grant and only under
  `apps.<site-slug>`: the extension refuses other paths before any window or signature, and the monad refuses them on its own
  (`NOT_GRANTED`). Uncleak revokes the grant (`revokedAt`, Secret again; "uncleak here only" skips it and leaves the grant until it
  expires). Expired and revoked grants both answer `GRANT_NOT_FOUND`. Cleaking while signed out creates no grant: a page write
  answers `SITE_NOT_GRANTED` until you cleak again signed in.
- **Protocol `cleaker-ext/1`** (`src/protocol.ts`), strictly validated, answered only for cleaked origins:
  `detect`, `requestWrite { namespace, expression, value, expectedHeadHash }`, `result { requestId }`. No
  `sign(bytes)`; `requestProof` is reserved (the executor key cannot prove identity). The origin is always the
  browser's `sender.origin`. Pages reach it via `externally_connectable` (cleaker.me, neurons.me, localhost) or, on
  any cleaked site, through the mark's `window.postMessage` bridge.
- **Approval:** the extension opens its own window (`approve.html`) that renders the canonical payload it will sign
  (origin, namespace, path, value, grant, the exact bytes). Approval is bound to the payload's sha256 + a nonce + the
  origin + a 2-minute TTL, kept in `chrome.storage.session` (survives a service-worker restart), single use; the signed
  body is delivered once, to that origin only. The page POSTs it to the monad (`POST /`, `grantId` inside the signed
  payload; signed bytes = the monad's `toStableJson`).
- **The panel and the popup are the cover's QR.me, and nothing else** (`src/ui/cover.tsx`): the GUI's own `QRme` from the
  this.gui dist with the props the cover's QRConnect gives it (perimeter, `.me` mark, `tuckPath`, the pencil), the collapsed
  `.me` door and, under it, the same Username / Secret entry with Claim · Recover Account. The perimeter is the namespace the
  extension is connected to (`cleaker.me` by default; the pencil changes it, e.g. `namespace.me`, or `ns @ http://host:port`
  for a namespace served elsewhere), and on a website `cleaker.me @ website.com` (namespace @ the active tab's host). Pushing
  the QR opens the Username, Enter opens the Secret. After sign-in the perimeter is `you.cleaker.me @ website.com`. Cleak /
  uncleak of the site in front and Sign out are two quiet lines under the open QR. No key, grant, config field or connection
  list is drawn. React, MUI and emotion go only into the panel/popup code (`assets/cover.js`).
- **Sign-in is the extension's own** (`src/identity.ts`, in the service worker, no React): the secret you type goes to the
  worker, which derives the identity with this.me (compound seed → kernel → claim key), opens the namespace through cleaker
  (claim, or sign in), writes **no grant**, and **discards the seed and the secret** in the same call. Kept: the executor key and the
  public identity (handle, namespace, identity hash). Signing out forgets the identity; it does not revoke site grants (only the
  claim key can, so uncleak asks for the Secret; they expire after 30 days anyway).
  Recover Account opens the namespace's own page (the phrase flow lives there; the extension holds no vault).
- **cleakerMark:** a small ⊙ in a closed shadow root on cleaked sites. No identity, unless you set "identity: shown"
  for that site (then `detect` includes the public key, grant and namespace).
- **Tier 1 (daemon):** `src/signer/daemonSigner.ts` is the seam (native messaging on this machine, or a networked TS
  monad as custodian). Not implemented; no native-messaging host is installed.

## Build and load

Uses the all.this root `node_modules` (vite, tsx, typescript, playwright); this.gui's peers (React, MUI, emotion) from the GUI's install.

```
cd modules/cleaker/Extension
node scripts/build.mjs          # -> dist/ (gitignored)
```
Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `modules/cleaker/Extension/dist`.
The dev `key` in `manifest.json` pins the id to `kpekljmhlpcemeogdonopojgpkcmikfb` (its private key was not kept:
unpacked/dev only). Chrome 137+ (Ed25519 in WebCrypto).

## Tests

```
../../../node_modules/.bin/tsx --test tests/unit/*.test.ts        # validation, permissions, approvals, canonical bytes vs the monad
node tests/browser/extension.browser.test.mjs                     # the unpacked extension in Playwright Chromium (new headless)
node tests/e2e/monad.e2e.test.mjs                                 # + a DISPOSABLE TS monad (temp dir, free port, killed after)
E2E_EXTERNAL_MONAD=http://localhost:7400 E2E_ROOT=localhost node tests/e2e/monad.e2e.test.mjs   # same flow on a loopback dev-env (new random user)
```
**Gateway origin guard:** a monad behind the netget gateway module (dev-env :7400) answers a browser call whose `Origin` is
`chrome-extension://<id>` with `403 ORIGIN_NOT_ALLOWED` unless that host (the id) is allowed by configuration,
`NETGET_GATEWAY_ORIGINS=<id>` (see netget `gateway/monadModule.mjs`). Only this extension's id is allowed, never every
`chrome-extension:` origin. This build's pinned id is `kpekljmhlpcemeogdonopojgpkcmikfb`; with it set, the dev-env run above
passes 54/54. Production (cleaker.me / netget.site) needs the final published extension id added to
`NETGET_GATEWAY_ORIGINS` on the VM, which is a production change and needs a separate yes. The disposable (plain) monad
has no such guard.
Chrome's host-permission prompt cannot be clicked by automation. The browser test therefore (1) checks the normal
build (no host access at install; a cleak requests exactly one origin) and (2) runs the rest on a **test build** that
declares the two test origins as `host_permissions` (`CLEAKER_EXT_TEST_HOSTS`), so `permissions.request` resolves
without a prompt. In that build `permissions.remove` cannot remove them on uncleak (Chrome refuses to remove declared
permissions); the normal build can.

## Files

`manifest.json` · `scripts/build.mjs` · `vite.config.mjs` · `src/sw.ts` (service worker) · `src/protocol.ts` ·
`src/canonical.ts` · `src/approvals.ts` · `src/connections.ts` · `src/origins.ts` · `src/config.ts` · `src/identity.ts` · `src/kv.ts` ·
`src/signer/{types,extensionSigner,daemonSigner}.ts` · `src/content.ts` (cleakerMark + bridge) · `src/ui/*` ·
`panel.html` · `popup.html` · `approve.html` · `tests/`.
