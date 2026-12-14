// cleaker-ext/1 -- what a page may say to the extension, strictly validated. Anything else gets no answer.
//
// - The requesting origin is NEVER a field of a message: it is what the browser reports (sender.origin / sender.url),
//   Agent-Protocol.md R2. A message carrying an 'origin' (or any unknown key) is invalid.
// - Typed operations only: there is no sign(bytes). A page asks for a WRITE (namespace, expression, value, head); the
//   extension builds the canonical payload itself, shows it, and signs only that.
// - requestProof (an identity proof) is reserved: the tier-2 key is an executor key under a grant, not the identity's
//   key, so it cannot prove identity. Refused with UNSUPPORTED_OPERATION in phase 1.
import { stableJson, type WriteRequest } from './canonical';

export const PROTOCOL = 'cleaker-ext/1';
export const EXTENSION_VERSION = '0.1.0';
export const MAX_VALUE_BYTES = 64 * 1024;
/** Never covered by a grant (monad claim/writeGrants.ts NEVER_GRANTED). Refused here too, before anything is shown. */
export const RESERVED_ROOTS = ['nodeGrants', 'keys', 'keychain'];

const NAMESPACE_RE = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;
const EXPRESSION_RE = /^[A-Za-z0-9_-]{1,64}(?:\.[A-Za-z0-9_-]{1,64}){0,31}$/;
const HEAD_RE = /^[A-Za-z0-9:_-]{1,256}$/;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export type PageMessage =
  | { protocol: typeof PROTOCOL; type: 'detect' }
  | { protocol: typeof PROTOCOL; type: 'requestWrite'; write: WriteRequest }
  | { protocol: typeof PROTOCOL; type: 'result'; requestId: string };

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string };

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function exactKeys(o: Record<string, unknown>, keys: string[]): boolean {
  const got = Object.keys(o).sort();
  const want = [...keys].sort();
  return got.length === want.length && got.every((k, i) => k === want[i]);
}

/** JSON data only: no undefined, functions, symbols, bigint, non-finite numbers, class instances; bounded depth. */
export function isJsonData(v: unknown, depth = 0): boolean {
  if (depth > 32) return false;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => isJsonData(x, depth + 1));
  if (isPlainObject(v)) return Object.values(v).every((x) => isJsonData(x, depth + 1));
  return false;
}

export function isReservedExpression(expression: string): boolean {
  const root = expression.split('.')[0];
  return RESERVED_ROOTS.includes(root);
}

export function validateWriteRequest(w: unknown): Validation<WriteRequest> {
  if (!isPlainObject(w) || !exactKeys(w, ['namespace', 'expression', 'value', 'expectedHeadHash'])) return { ok: false, error: 'INVALID_WRITE' };
  const { namespace, expression, value, expectedHeadHash } = w;
  if (typeof namespace !== 'string' || !NAMESPACE_RE.test(namespace)) return { ok: false, error: 'INVALID_NAMESPACE' };
  if (typeof expression !== 'string' || !EXPRESSION_RE.test(expression)) return { ok: false, error: 'INVALID_EXPRESSION' };
  if (isReservedExpression(expression)) return { ok: false, error: 'RESERVED_PATH' };
  if (expectedHeadHash !== null && (typeof expectedHeadHash !== 'string' || !HEAD_RE.test(expectedHeadHash))) return { ok: false, error: 'INVALID_HEAD' };
  if (!isJsonData(value)) return { ok: false, error: 'INVALID_VALUE' };
  if (new TextEncoder().encode(stableJson(value)).length > MAX_VALUE_BYTES) return { ok: false, error: 'VALUE_TOO_LARGE' };
  return { ok: true, value: { namespace, expression, value, expectedHeadHash: expectedHeadHash as string | null } };
}

export function validatePageMessage(m: unknown): Validation<PageMessage> {
  if (!isPlainObject(m) || m.protocol !== PROTOCOL || typeof m.type !== 'string') return { ok: false, error: 'INVALID_MESSAGE' };
  switch (m.type) {
    case 'detect':
      return exactKeys(m, ['protocol', 'type']) ? { ok: true, value: { protocol: PROTOCOL, type: 'detect' } } : { ok: false, error: 'INVALID_MESSAGE' };
    case 'requestWrite': {
      if (!exactKeys(m, ['protocol', 'type', 'write'])) return { ok: false, error: 'INVALID_MESSAGE' };
      const w = validateWriteRequest(m.write);
      return w.ok ? { ok: true, value: { protocol: PROTOCOL, type: 'requestWrite', write: w.value } } : w;
    }
    case 'result':
      if (!exactKeys(m, ['protocol', 'type', 'requestId']) || typeof m.requestId !== 'string' || !REQUEST_ID_RE.test(m.requestId)) return { ok: false, error: 'INVALID_MESSAGE' };
      return { ok: true, value: { protocol: PROTOCOL, type: 'result', requestId: m.requestId } };
    case 'requestProof':
      return { ok: false, error: 'UNSUPPORTED_OPERATION' };
    default:
      return { ok: false, error: 'INVALID_MESSAGE' };
  }
}

export function validGrantId(id: unknown): id is string {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id); // monad writeGrants.ts GRANT_ID
}
export function validNamespace(ns: unknown): ns is string {
  return typeof ns === 'string' && NAMESPACE_RE.test(ns);
}
