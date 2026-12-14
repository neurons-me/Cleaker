// Origins and the per-site permission a cleak grants. Only http(s) pages can be cleaked; the pattern is the exact
// origin (scheme, host, port) and nothing wider.

export function originOf(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!u.hostname || u.hostname.includes('*')) return null;
  return u.origin;
}

/** The one host-permission / content-script match pattern for an origin: "https://example.com/*". */
export function patternFor(origin: string): string {
  const o = originOf(origin);
  if (!o || o !== origin) throw new Error('NOT_AN_ORIGIN');
  return o + '/*';
}

/** A registered content-script id for an origin (ids must not start with "_"; hex keeps it collision-free). */
export function scriptIdFor(origin: string): string {
  return 'cm-' + [...new TextEncoder().encode(origin)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The browser-reported origin of a message sender. Never a field of the message. */
export function senderOrigin(sender: { origin?: string; url?: string } | undefined): string | null {
  if (!sender) return null;
  return originOf(sender.origin && sender.origin !== 'null' ? sender.origin + '/' : sender.url);
}
