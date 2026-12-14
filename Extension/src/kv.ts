// A tiny async key-value seam: chrome.storage.{local,session} in the extension, a Map in unit tests.
export interface KV {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export function chromeKV(area: { get(k: string): Promise<Record<string, unknown>>; set(o: Record<string, unknown>): Promise<void>; remove(k: string): Promise<void> }): KV {
  return {
    async get<T>(key: string) { return (await area.get(key))[key] as T | undefined; },
    async set(key, value) { await area.set({ [key]: value }); },
    async remove(key) { await area.remove(key); },
  };
}

export function memoryKV(): KV & { dump(): Record<string, unknown> } {
  const m = new Map<string, unknown>();
  return {
    async get<T>(key: string) { return structuredClone(m.get(key)) as T | undefined; },
    async set(key, value) { m.set(key, structuredClone(value)); },
    async remove(key) { m.delete(key); },
    dump: () => Object.fromEntries(m),
  };
}
