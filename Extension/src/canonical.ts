// The exact bytes the monad verifies for a write (modules/monad claim/replay.ts):
//   isNamespaceWriteAuthorized() checks the signature over toStableJson(body minus signature, signedPayload,
//   signatureEncoding, signatureFormat). An executor write under a grant (claim/writeGrants.ts, step 4) is the same
//   POST / body as the owner's, with grantId INSIDE what its key signs.
// stableJson below is that toStableJson, character for character (keys sorted at every level, JSON.stringify leaves);
// tests/unit/canonical.test.ts checks it against the monad's own function and this.me's normalizeProofMessage.

export function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return '{' + Object.keys(obj).sort().map((k) => JSON.stringify(k) + ':' + stableJson(obj[k])).join(',') + '}';
}

export type WriteRequest = { namespace: string; expression: string; value: unknown; expectedHeadHash: string | null };

/** The signed fields of a write under a grant -- exactly what the monad's POST / receives (plus signedPayload, signature). */
export type WriteFields = {
  operation: 'write';
  expression: string;
  value: unknown;
  namespace: string;
  expectedHeadHash: string | null;
  grantId: string;
};

export function writeFields(req: WriteRequest, grantId: string): WriteFields {
  return { operation: 'write', expression: req.expression, value: req.value, namespace: req.namespace, expectedHeadHash: req.expectedHeadHash, grantId };
}

export type SignedWriteBody = WriteFields & { signedPayload: string; signature: string };

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function base64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function base64url(bytes: Uint8Array): string {
  return base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomId(bytes = 18): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
