// The signer seam. Tier 2 (this extension) fills it with a non-extractable WebCrypto key; tier 1 (a daemon) will fill
// it later. A signer is reached only from an approved approval (approvals.ts approve()): no page message reaches it,
// and it signs only a canonical write payload the extension built itself -- never arbitrary bytes from a page.
export type CustodyTier = 'daemon' | 'extension';

export interface ExecutorSigner {
  readonly tier: CustodyTier;
  /** The executor's raw Ed25519 public key, base64url (32 bytes): what the owner writes in nodeGrants.<id>. */
  publicKeyRaw(): Promise<string>;
  /** Signs a canonical write payload (stableJson of the write fields, grantId included). Standard base64 signature. */
  signCanonicalWrite(signedPayload: string): Promise<string>;
}
