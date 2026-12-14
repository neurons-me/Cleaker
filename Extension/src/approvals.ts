// Pending approvals (chrome.storage.session: they survive a service-worker restart, not a browser restart).
//
// One approval = one canonical payload the extension built from a validated request. It is bound to:
//   - the payload's sha256 (what the approval window rendered, and what gets signed),
//   - a random nonce shown to the window,
//   - the requesting origin as the browser reported it,
//   - a TTL.
// Approve is single use: a decided approval can never be approved (or signed) again. The signed result is delivered
// once, and only to the same origin; after that it is gone from storage.
import { randomId, sha256Hex, stableJson, type SignedWriteBody, type WriteFields } from './canonical';
import type { KV } from './kv';

export const APPROVAL_TTL_MS = 2 * 60 * 1000;
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'delivered';
export type Approval = {
  requestId: string;
  nonce: string;
  origin: string;
  fields: WriteFields;
  signedPayload: string;
  payloadHash: string;
  createdAt: number;
  expiresAt: number;
  status: ApprovalStatus;
  body?: SignedWriteBody;
};

const keyOf = (id: string) => 'approval:' + id;
const inFlight = new Set<string>();

export async function createApproval(kv: KV, input: { origin: string; fields: WriteFields; now: number; ttlMs?: number }): Promise<Approval> {
  const signedPayload = stableJson(input.fields);
  const a: Approval = {
    requestId: randomId(18),
    nonce: randomId(16),
    origin: input.origin,
    fields: input.fields,
    signedPayload,
    payloadHash: await sha256Hex(signedPayload),
    createdAt: input.now,
    expiresAt: input.now + (input.ttlMs ?? APPROVAL_TTL_MS),
    status: 'pending',
  };
  await kv.set(keyOf(a.requestId), a);
  return a;
}

export async function getApproval(kv: KV, requestId: string): Promise<Approval | null> {
  return (await kv.get<Approval>(keyOf(requestId))) ?? null;
}

export type ApproveResult = { ok: true } | { ok: false; error: 'NOT_FOUND' | 'ALREADY_DECIDED' | 'EXPIRED' | 'MISMATCH' | 'BUSY' | 'SIGN_FAILED' };

export async function approve(
  kv: KV,
  requestId: string,
  shown: { payloadHash: string; nonce: string },
  now: number,
  sign: (signedPayload: string) => Promise<string>,
): Promise<ApproveResult> {
  if (inFlight.has(requestId)) return { ok: false, error: 'BUSY' };
  inFlight.add(requestId);
  try {
    const a = await getApproval(kv, requestId);
    if (!a) return { ok: false, error: 'NOT_FOUND' };
    if (a.status !== 'pending') return { ok: false, error: 'ALREADY_DECIDED' };
    if (now > a.expiresAt) {
      await kv.set(keyOf(requestId), { ...a, status: 'expired' });
      return { ok: false, error: 'EXPIRED' };
    }
    // Bound to what was shown, and re-derived from the fields right before signing: if anything changed, nothing is signed.
    if (shown.payloadHash !== a.payloadHash || shown.nonce !== a.nonce) return { ok: false, error: 'MISMATCH' };
    if (stableJson(a.fields) !== a.signedPayload || (await sha256Hex(a.signedPayload)) !== a.payloadHash) return { ok: false, error: 'MISMATCH' };
    // Decided before signing: a crash after this point leaves it decided-without-signature, never signable twice.
    await kv.set(keyOf(requestId), { ...a, status: 'approved' });
    let signature: string;
    try { signature = await sign(a.signedPayload); } catch {
      await kv.set(keyOf(requestId), { ...a, status: 'rejected' });
      return { ok: false, error: 'SIGN_FAILED' };
    }
    await kv.set(keyOf(requestId), { ...a, status: 'approved', body: { ...a.fields, signedPayload: a.signedPayload, signature } });
    return { ok: true };
  } finally {
    inFlight.delete(requestId);
  }
}

export async function reject(kv: KV, requestId: string): Promise<boolean> {
  const a = await getApproval(kv, requestId);
  if (!a || a.status !== 'pending') return false;
  await kv.set(keyOf(requestId), { ...a, status: 'rejected' });
  return true;
}

export type ResultView =
  | { status: 'pending'; expiresAt: number }
  | { status: 'rejected' | 'expired' | 'consumed' }
  | { status: 'approved'; body: SignedWriteBody };

/** What the requesting origin may learn about its request. null = say nothing (unknown id, or another origin). */
export async function collectResult(kv: KV, requestId: string, origin: string, now: number): Promise<ResultView | null> {
  const a = await getApproval(kv, requestId);
  if (!a || a.origin !== origin) return null;
  if (a.status === 'pending') {
    if (now > a.expiresAt) {
      await kv.set(keyOf(requestId), { ...a, status: 'expired' });
      return { status: 'expired' };
    }
    return { status: 'pending', expiresAt: a.expiresAt };
  }
  if (a.status === 'approved' && a.body) {
    const { body, ...rest } = a;
    await kv.set(keyOf(requestId), { ...rest, status: 'delivered' }); // delivered once; the signature leaves storage
    return { status: 'approved', body };
  }
  if (a.status === 'approved') return { status: 'pending', expiresAt: a.expiresAt }; // signing in progress
  if (a.status === 'delivered') return { status: 'consumed' };
  return { status: a.status };
}
