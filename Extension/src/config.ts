// What the extension is connected to and who it signed in as. No secret, no seed: the public identity only.
//   root      the namespace the extension is connected to (cleaker.me by default, or namespace.me, ...)
//   transport where that namespace answers (an origin); https://<root> unless the person pointed it somewhere else
//   deviceId  this device's id; a site's grant is nodeGrants.<deviceId>-<site slug> (site.ts). Signing in writes NO grant.
//   identity  set once the sign-in wrote the grant: the handle, the full namespace, the identity hash
import type { KV } from './kv';
import { validGrantId, validNamespace } from './protocol';
import type { PublicIdentity } from './identity';

export const DEFAULT_ROOT = 'cleaker.me';
export type ExtConfig = { root: string; transport: string; deviceId: string; identity: PublicIdentity | null };
const KEY = 'config';

export function defaultDeviceId(publicKeyRaw: string): string {
  return 'cleaker-ext-' + publicKeyRaw.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toLowerCase();
}

export const defaultTransport = (root: string) => 'https://' + root;

function transportOk(t: unknown): t is string {
  if (typeof t !== 'string') return false;
  try { const u = new URL(t); return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin === t; } catch { return false; }
}

export async function readConfig(kv: KV, publicKeyRaw: string): Promise<ExtConfig> {
  const c = await kv.get<Partial<ExtConfig>>(KEY);
  const root = validNamespace(c?.root) ? c!.root! : DEFAULT_ROOT;
  const id = c?.identity;
  return {
    root,
    transport: transportOk(c?.transport) ? c!.transport! : defaultTransport(root),
    deviceId: validGrantId(c?.deviceId) ? c!.deviceId! : defaultDeviceId(publicKeyRaw),
    identity: id && typeof id.handle === 'string' && typeof id.namespace === 'string' && id.namespace.endsWith('.' + root) ? id : null,
  };
}

export async function writeConfig(kv: KV, c: ExtConfig): Promise<ExtConfig> {
  await kv.set(KEY, c);
  return c;
}

/** Where the person is connected: a namespace, optionally the origin it answers at ("e2e.local @ http://127.0.0.1:7400").
 *  Changing it signs the extension out (the identity belongs to the namespace it signed in to). */
export function parseConnection(input: unknown): { root: string; transport: string | null } | null {
  if (typeof input !== 'string') return null;
  const [rawRoot, rawAt] = input.replace(/^me:\/\//, '').split(/\s+@\s+/);
  const root = (rawRoot || '').trim().replace(/\/.*$/, '').toLowerCase();
  if (!validNamespace(root)) return null;
  const at = (rawAt || '').trim();
  if (!at) return { root, transport: null };
  const asUrl = /^https?:\/\//.test(at) ? at : (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(at) ? 'http://' + at : 'https://' + at);
  try { return { root, transport: new URL(asUrl).origin }; } catch { return null; }
}
