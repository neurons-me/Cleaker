// One grant per cleaked site, limited to that site's node of the tree.
//
//   slug      the site's origin as ONE tree segment: the host with every "." written __DOT__ (website.com ->
//             website__DOT__com), a port as __COLON__<port>, an http (not https) origin prefixed __HTTP__. Deterministic, readable,
//             reversible, and a plain .me path segment ([A-Za-z0-9_-]); a very long name is cut and ends in a hash of its origin.
//   node      apps.<slug>
//   grant id  <device-id>-<slug>          (the monad's GRANT_ID: [A-Za-z0-9_-]{1,64})
//   grant     nodeGrants.<grant id> = { executorPublicKey, nodePath: "apps.<slug>", operations: ["write"], expiresAt }
//
// A page of that site may write only apps.<slug> and below; the extension refuses anything else before it shows or signs.

export const GRANT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const APPS_ROOT = 'apps';
const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;
const GRANT_ID_MAX = 64;

function shortHash(text: string): string {
  let a = 0x811c9dc5, b = 0xc9dc5118;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0').slice(0, 4);
}

/** The origin as a tree segment, or null if it is not an http(s) origin. maxLength leaves room for the device id in the grant id. */
export function siteSlug(origin: string, maxLength = 43): string | null {
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.origin !== origin || !u.hostname) return null;
  let host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  let slug = (u.protocol === 'http:' ? '__HTTP__' : '') + host.split('.').join('__DOT__').split(':').join('__COLON__') + (u.port ? '__COLON__' + u.port : '');
  slug = slug.replace(/[^A-Za-z0-9_-]/g, '_');
  if (slug.length > maxLength) slug = slug.slice(0, maxLength - 13) + '_' + shortHash(origin);
  return SEGMENT.test(slug) ? slug : null;
}

export const siteNodePath = (slug: string) => APPS_ROOT + '.' + slug;

/** nodeGrants.<device-id>-<slug>: the id fits the monad's 64 characters whatever the device id is. */
export function siteGrantId(deviceId: string, origin: string): string | null {
  const slug = siteSlug(origin, GRANT_ID_MAX - deviceId.length - 1);
  return slug ? deviceId + '-' + slug : null;
}

/** The slug that goes with a grant id made by siteGrantId (the extension's own, when it checks a stored grant). */
export function slugOfGrant(deviceId: string, grantId: string): string | null {
  return grantId.startsWith(deviceId + '-') ? grantId.slice(deviceId.length + 1) : null;
}

/** May a page of this site write here: the site's node itself, or a strict sub-path of it. No bracket, slash or space spellings. */
export function pathAllowed(expression: string, slug: string): boolean {
  const parts = expression.split('.');
  if (parts.length < 2 || !parts.every((p) => SEGMENT.test(p))) return false;
  return parts[0] === APPS_ROOT && parts[1] === slug;
}

export type SiteGrant = { id: string; slug: string; nodePath: string; expiresAt: number; namespace: string };

export function siteGrantRecord(executorPublicKey: string, origin: string, slug: string, expiresAt: number) {
  return { executorPublicKey, nodePath: siteNodePath(slug), operations: ['write'], label: 'cleaker extension on ' + origin, expiresAt };
}
