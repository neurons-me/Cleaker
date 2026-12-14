// The person's connections: the sites they cleaked, as a list (chrome.storage.local "connections"). A connection is
// also a host permission and a registered content script for that origin; this list is the person's view of them.
// revealIdentity: whether this site may learn the extension's public identity on detect. Off by default.
import type { KV } from './kv';
import type { SiteGrant } from './site';

// grant: the scoped grant the extension wrote for this site when it was cleaked while signed in (site.ts); null = none.
export type Connection = { origin: string; cleakedAt: number; revealIdentity: boolean; grant: SiteGrant | null };
const KEY = 'connections';

export async function listConnections(kv: KV): Promise<Connection[]> {
  const list = await kv.get<Connection[]>(KEY);
  return Array.isArray(list) ? list : [];
}

export async function findConnection(kv: KV, origin: string | null): Promise<Connection | null> {
  if (!origin) return null;
  return (await listConnections(kv)).find((c) => c.origin === origin) ?? null;
}

export async function addConnection(kv: KV, origin: string, now: number): Promise<Connection[]> {
  const list = await listConnections(kv);
  if (!list.some((c) => c.origin === origin)) list.push({ origin, cleakedAt: now, revealIdentity: false, grant: null });
  await kv.set(KEY, list);
  return list;
}

export async function removeConnection(kv: KV, origin: string): Promise<Connection[]> {
  const list = (await listConnections(kv)).filter((c) => c.origin !== origin);
  await kv.set(KEY, list);
  return list;
}

export async function setRevealIdentity(kv: KV, origin: string, reveal: boolean): Promise<Connection[]> {
  const list = (await listConnections(kv)).map((c) => (c.origin === origin ? { ...c, revealIdentity: Boolean(reveal) } : c));
  await kv.set(KEY, list);
  return list;
}

export async function setSiteGrant(kv: KV, origin: string, grant: SiteGrant | null): Promise<Connection[]> {
  const list = (await listConnections(kv)).map((c) => (c.origin === origin ? { ...c, grant } : c));
  await kv.set(KEY, list);
  return list;
}
