// Packages the bundle takes as they are (no types shipped for these entries).
declare module 'js-sha3' { const sha3: { keccak256(input: string): string }; export default sha3; }
declare module 'this.me' {
  const ME: unknown; export default ME;
  export function deriveBranchProofSeed(seedHex: string, username: string): Promise<unknown>;
  export function importEd25519SigningKey(seed: unknown): Promise<{ privateKey: unknown; publicKey: unknown }>;
  export function normalizeProofMessage(fields: Record<string, unknown>): string;
  export function signEd25519Proof(privateKey: unknown, message: string): Promise<string>;
}
declare module 'cleaker' { const cleaker: (kernel: unknown, options?: Record<string, unknown>) => unknown; export default cleaker; }
