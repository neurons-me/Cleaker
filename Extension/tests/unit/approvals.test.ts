import test from 'node:test';
import assert from 'node:assert/strict';
import { approve, collectResult, createApproval, getApproval, reject } from '../../src/approvals';
import { sha256Hex, stableJson, writeFields } from '../../src/canonical';
import { memoryKV } from '../../src/kv';

const fields = (value: unknown = 'hola') => writeFields({ namespace: 'o.local', expression: 'notes.a', value, expectedHeadHash: 'h' }, 'g1');
const signer = () => { const signed: string[] = []; return { signed, sign: async (p: string) => { signed.push(p); return 'sig:' + p.length; } }; };
const A = 'https://a.example';
const B = 'https://b.example';

test('the approval is bound to the canonical payload: hash, nonce, origin', async () => {
  const kv = memoryKV();
  const a = await createApproval(kv, { origin: A, fields: fields(), now: 1000 });
  assert.equal(a.signedPayload, stableJson(fields()));
  assert.equal(a.payloadHash, await sha256Hex(a.signedPayload));
  assert.notEqual(a.nonce, a.requestId);
  const s = signer();
  assert.deepEqual(await approve(kv, a.requestId, { payloadHash: 'x'.repeat(64), nonce: a.nonce }, 1001, s.sign), { ok: false, error: 'MISMATCH' });
  assert.deepEqual(await approve(kv, a.requestId, { payloadHash: a.payloadHash, nonce: 'wrong' }, 1001, s.sign), { ok: false, error: 'MISMATCH' });
  assert.equal(s.signed.length, 0, 'nothing signed on a mismatch');
});

test('a payload changed after it was shown is not signed', async () => {
  const kv = memoryKV();
  const a = await createApproval(kv, { origin: A, fields: fields('shown'), now: 1000 });
  const stored = await getApproval(kv, a.requestId);
  await kv.set('approval:' + a.requestId, { ...stored, fields: fields('swapped') }); // tamper the stored fields
  const s = signer();
  assert.deepEqual(await approve(kv, a.requestId, { payloadHash: a.payloadHash, nonce: a.nonce }, 1001, s.sign), { ok: false, error: 'MISMATCH' });
  assert.equal(s.signed.length, 0);
});

test('no signature without approval; single use; delivered once, only to the same origin', async () => {
  const kv = memoryKV();
  const a = await createApproval(kv, { origin: A, fields: fields(), now: 1000 });
  assert.deepEqual(await collectResult(kv, a.requestId, A, 1001), { status: 'pending', expiresAt: a.expiresAt });
  const s = signer();
  assert.deepEqual(await approve(kv, a.requestId, { payloadHash: a.payloadHash, nonce: a.nonce }, 1002, s.sign), { ok: true });
  assert.deepEqual(s.signed, [a.signedPayload], 'exactly the canonical payload is signed');
  assert.deepEqual(await approve(kv, a.requestId, { payloadHash: a.payloadHash, nonce: a.nonce }, 1003, s.sign), { ok: false, error: 'ALREADY_DECIDED' });
  assert.equal(s.signed.length, 1);
  assert.equal(await collectResult(kv, a.requestId, B, 1004), null, 'another origin learns nothing');
  const r = await collectResult(kv, a.requestId, A, 1004);
  assert.equal(r?.status, 'approved');
  assert.equal((r as any).body.signedPayload, a.signedPayload);
  assert.deepEqual(await collectResult(kv, a.requestId, A, 1005), { status: 'consumed' });
  assert.equal((await getApproval(kv, a.requestId))?.body, undefined, 'the signature left storage');
});

test('expired and rejected approvals cannot be signed', async () => {
  const kv = memoryKV();
  const s = signer();
  const a = await createApproval(kv, { origin: A, fields: fields(), now: 1000, ttlMs: 50 });
  assert.deepEqual(await approve(kv, a.requestId, { payloadHash: a.payloadHash, nonce: a.nonce }, 2000, s.sign), { ok: false, error: 'EXPIRED' });
  const b = await createApproval(kv, { origin: A, fields: fields(), now: 1000 });
  assert.equal(await reject(kv, b.requestId), true);
  assert.deepEqual(await approve(kv, b.requestId, { payloadHash: b.payloadHash, nonce: b.nonce }, 1001, s.sign), { ok: false, error: 'ALREADY_DECIDED' });
  assert.deepEqual(await collectResult(kv, b.requestId, A, 1002), { status: 'rejected' });
  assert.equal(s.signed.length, 0);
  assert.deepEqual(await approve(kv, 'nope'.repeat(5), { payloadHash: '', nonce: '' }, 1, s.sign), { ok: false, error: 'NOT_FOUND' });
});

test('concurrent approvals of one request sign once', async () => {
  const kv = memoryKV();
  const a = await createApproval(kv, { origin: A, fields: fields(), now: 1000 });
  const s = signer();
  const shown = { payloadHash: a.payloadHash, nonce: a.nonce };
  const rs = await Promise.all([approve(kv, a.requestId, shown, 1001, s.sign), approve(kv, a.requestId, shown, 1001, s.sign)]);
  assert.equal(rs.filter((r) => r.ok).length, 1);
  assert.equal(s.signed.length, 1);
});
