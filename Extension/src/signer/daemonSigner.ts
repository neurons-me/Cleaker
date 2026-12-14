// Tier 1 (NOT IMPLEMENTED in phase 1): a device daemon holds the key and signs; the extension only relays.
//
// TODO(phase 2): fill ExecutorSigner with one of two transports, chosen by what is reachable:
//   - 'native': a daemon on THIS machine via chrome.runtime.connectNative(host) (native messaging host
//     'me.neurons.cleaker'; host manifest in ~/Library/Application Support/Google/Chrome/NativeMessagingHosts/ on macOS,
//     installed only with the owner's yes). Length-prefixed JSON on stdio. Not tied to Rust: any process that speaks it.
//   - 'network': a monad of the person's (the TS monad on their computer or Pi, AgentsInTheTree.md §3a) as custodian,
//     over HTTP/NRP, paired once; the device shows and approves the exact operation itself.
// Either way the daemon's key is registered exactly like tier 2's: the owner writes nodeGrants.<id> with its public
// key (monad claim/writeGrants.ts). The approval rules do not change: the extension (or the device) renders the
// canonical payload, binds approval to its hash + nonce + origin + TTL, single use.
import type { ExecutorSigner } from './types';

export type DaemonTransport = { kind: 'native'; host: string } | { kind: 'network'; origin: string };

export class DaemonSigner implements ExecutorSigner {
  readonly tier = 'daemon' as const;
  constructor(readonly transport: DaemonTransport) {}
  async publicKeyRaw(): Promise<string> { throw new Error('DAEMON_NOT_IMPLEMENTED'); }
  async signCanonicalWrite(_signedPayload: string): Promise<string> { throw new Error('DAEMON_NOT_IMPLEMENTED'); }
}

/** Phase 1 always answers null: no daemon is probed yet. */
export async function findDaemon(): Promise<DaemonSigner | null> {
  return null;
}
