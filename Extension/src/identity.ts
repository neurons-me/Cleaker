// Sign-in and the owner's writes, in the service worker. The extension is a trusted client, so the person types their secret
// into its own panel; the secret and the seed that comes from it live here only for the length of one call:
//
//   signIn      derive the identity with this.me (compound seed -> kernel), open the namespace through cleaker (claim, or sign in).
//               Writes NOTHING: the extension needs no node of its own, so signing in gives its key no power at all.
//   writeAsOwner  the same derivation, then ONE write signed with the claim key (deriveBranchProofSeed): the per-site grant when a
//               site is cleaked, its revocation when it is uncleaked. The secret is asked for again each time (never kept).
//
// Nothing about the secret or the seed is stored, logged or returned. What stays after sign-in is the executor key
// (non-extractable, in IndexedDB) and the public identity (handle, namespace, identity hash).
//
// This is the code path the GUI's cover takes (SeedSessionProvider.loginWithCleaker -> createCleakerSession -> signAndWrite).
// createCleakerSession itself is in no public entry of the GUI dist (only through <Cleaker>, React), so the SW cannot import it;
// it re-composes the same libraries (this.me, cleaker, js-sha3) in the same order.
import ME, { deriveBranchProofSeed, importEd25519SigningKey, normalizeProofMessage, signEd25519Proof } from 'this.me';
import cleaker from 'cleaker';
import sha3 from 'js-sha3';

// signedRequest.deriveCompoundSeed of the GUI (same domain, same keccak256): the dist's 'this.gui/cleaker' entry would be the
// import, but that entry's shared chunk begins with import "react", which the service worker must not load.
const COMPOUND_SEED_DOMAIN = 'me.seed/compound:v1::';
const deriveCompoundSeed = (username: string, secret: string): string => sha3.keccak256(COMPOUND_SEED_DOMAIN + username + '::' + secret);

export type PublicIdentity = { handle: string; namespace: string; identityHash: string; signedInAt: number };
type Open = { root: string; transport: string; handle: string; secret: string; claim: boolean; fetchImpl?: typeof fetch };

/** <handle>.<root>, the root is never added twice. */
export function fullNamespace(handle: string, root: string): string {
  const h = handle.trim().toLowerCase();
  return h === root || h.endsWith('.' + root) ? h : h + '.' + root;
}
export const handleOf = (full: string, root: string) => (full.endsWith('.' + root) ? full.slice(0, -root.length - 1) : full);

async function withOwner<T>(input: Open, fn: (o: { full: string; handle: string; identityHash: string; seed: string; doFetch: typeof fetch }) => Promise<T>): Promise<T> {
  const doFetch = input.fetchImpl ?? fetch.bind(globalThis);
  const full = fullNamespace(input.handle, input.root);
  const handle = handleOf(full, input.root);
  if (!handle || handle.includes('.')) throw new Error('INVALID_HANDLE');
  if (!input.secret) throw new Error('SECRET_REQUIRED');
  let seed: string | null = deriveCompoundSeed(handle, input.secret);
  let kernel: any = new (ME as any)(handle, input.secret, { namespace: input.root });
  try {
    const node: any = cleaker(kernel, { bootstrap: [input.transport], fetcher: doFetch, live: false });
    const opened = input.claim ? await node.claim({ namespace: full }) : await node.signIn({ namespace: full });
    const identityHash = String(opened?.identityHash || '');
    if (!identityHash) throw new Error('NO_IDENTITY');
    return await fn({ full, handle, identityHash, seed: seed!, doFetch });
  } finally {
    seed = null; // the seed, the kernel and the key go out of scope here; none of them was stored
    kernel = null;
  }
}

export async function signIn(input: Open): Promise<PublicIdentity> {
  return withOwner(input, async (o) => ({ handle: o.handle, namespace: o.full, identityHash: o.identityHash, signedInAt: Date.now() }));
}

/** One write to the owner's own namespace, signed with the claim key. The monad checks it like any owner write. */
export async function writeAsOwner(input: Open, expression: string, value: unknown): Promise<void> {
  await withOwner({ ...input, claim: false }, async (o) => {
    const headers = { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-host': o.full };
    const headRes = await o.doFetch(input.transport + '/api/v1/write-head?namespace=' + encodeURIComponent(o.full), { headers });
    if (!headRes.ok) throw new Error('WRITE_HEAD_FAILED_' + headRes.status);
    const { expectedHeadHash } = await headRes.json();
    const fields = { operation: 'write', expression, value, identityHash: o.identityHash, namespace: o.full, expectedHeadHash };
    const signedPayload = normalizeProofMessage(fields);
    const { privateKey } = await importEd25519SigningKey(await deriveBranchProofSeed(o.seed, o.handle));
    const signature = await signEd25519Proof(privateKey, signedPayload);
    const res = await o.doFetch(input.transport + '/', { method: 'POST', headers, body: JSON.stringify({ ...fields, signedPayload, signature }) });
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      throw new Error('OWNER_WRITE_REFUSED_' + res.status + (j?.error ? ':' + j.error : ''));
    }
  });
}
