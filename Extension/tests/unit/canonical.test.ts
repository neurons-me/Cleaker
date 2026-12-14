// The bytes the extension signs are the bytes the monad verifies: stableJson vs the monad's own toStableJson
// (modules/monad claim/replay.ts) and this.me's normalizeProofMessage; and a WebCrypto Ed25519 signature made the way
// the extension makes it verifies with the monad's own key conversion and verifier.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { base64, base64url, stableJson, writeFields } from '../../src/canonical';

const MONAD = path.resolve(import.meta.dirname, '../../../../monad/Typescript/src');
// Importing replay.ts loads the monad's kernel manager: keep its state in a temp dir, never the machine's.
process.env.ME_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cleaker-ext-unit-'));
const replay = await import(pathToFileURL(path.join(MONAD, 'claim/replay.ts')).href);
const keychain = await import(pathToFileURL(path.join(MONAD, 'claim/keychain.ts')).href);
const me = await import('this.me');
test.after(() => fs.rmSync(process.env.ME_STATE_DIR!, { recursive: true, force: true }));

const samples: unknown[] = [
  null, 0, -1.5, 1e21, 'ñandú ✓ "quoted" \\ \n', true, [], {}, [1, 'a', null, { b: 2, a: 1 }],
  { z: 1, a: { y: [3, 2, 1], b: { d: 'x', c: null } }, 'é': 'unicode key', '10': 'num-like', '2': 'k' },
  writeFields({ namespace: 'owner.e2e.local', expression: 'notes.hi', value: { msg: 'hola', n: [1, 2] }, expectedHeadHash: 'abc123' }, 'ext-1'),
];

test('stableJson === monad toStableJson === this.me normalizeProofMessage', () => {
  for (const s of samples) {
    assert.equal(stableJson(s), replay.toStableJson(s));
    assert.equal(stableJson(s), me.normalizeProofMessage(s));
  }
});

test('write fields carry grantId inside what is signed, and nothing else', () => {
  const f = writeFields({ namespace: 'n.local', expression: 'a.b', value: 1, expectedHeadHash: 'h' }, 'g1');
  assert.deepEqual(Object.keys(f).sort(), ['expectedHeadHash', 'expression', 'grantId', 'namespace', 'operation', 'value']);
  assert.equal(stableJson(f), '{"expectedHeadHash":"h","expression":"a.b","grantId":"g1","namespace":"n.local","operation":"write","value":1}');
});

test('an Ed25519 WebCrypto signature (as the extension signs) verifies with the monad verifier; a changed body does not', async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
  assert.equal(pair.privateKey.extractable, false);
  const raw = base64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const pem = keychain.rawEd25519PublicKeyToPem(raw);
  assert.ok(pem, 'monad accepts the raw base64url public key');
  const fields = writeFields({ namespace: 'owner.e2e.local', expression: 'notes.x', value: { a: 1 }, expectedHeadHash: 'h1' }, 'ext-1');
  const signedPayload = stableJson(fields);
  const signature = base64(new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(signedPayload))));
  const body = { ...fields, signedPayload, signature };
  assert.equal(replay.isNamespaceWriteAuthorized({ claimIdentityHash: 'executor:x', claimPublicKey: pem, body }), true);
  assert.equal(replay.isNamespaceWriteAuthorized({ claimIdentityHash: 'executor:x', claimPublicKey: pem, body: { ...body, value: { a: 2 } } }), false);
  assert.equal(replay.isNamespaceWriteAuthorized({ claimIdentityHash: 'executor:x', claimPublicKey: pem, body: { ...body, grantId: 'other' } }), false);
});
