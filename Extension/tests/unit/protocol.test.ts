import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL, validatePageMessage, validateWriteRequest, MAX_VALUE_BYTES } from '../../src/protocol';

const w = (over: Record<string, unknown> = {}) => ({ namespace: 'owner.cleaker.me', expression: 'notes.hi', value: { a: 1 }, expectedHeadHash: 'abc', ...over });
const msg = (m: Record<string, unknown>) => ({ protocol: PROTOCOL, ...m });

test('detect / result / requestWrite: exact shapes only', () => {
  assert.equal(validatePageMessage(msg({ type: 'detect' })).ok, true);
  assert.equal(validatePageMessage(msg({ type: 'detect', extra: 1 })).ok, false);
  assert.equal(validatePageMessage({ protocol: 'cleaker-ext/2', type: 'detect' }).ok, false);
  assert.equal(validatePageMessage(msg({ type: 'result', requestId: 'a'.repeat(24) })).ok, true);
  assert.equal(validatePageMessage(msg({ type: 'result', requestId: 'short' })).ok, false);
  assert.equal(validatePageMessage(msg({ type: 'requestWrite', write: w() })).ok, true);
  assert.equal(validatePageMessage(null).ok, false);
  assert.equal(validatePageMessage('detect').ok, false);
});

test('the origin is never taken from a message', () => {
  const r = validatePageMessage(msg({ type: 'requestWrite', write: w(), origin: 'https://cleaker.me' }));
  assert.deepEqual(r, { ok: false, error: 'INVALID_MESSAGE' });
  assert.equal(validateWriteRequest(w({ origin: 'https://cleaker.me' })).ok, false);
});

test('no generic signing: unknown operations and requestProof are refused', () => {
  assert.deepEqual(validatePageMessage(msg({ type: 'sign', bytes: 'AAAA' })), { ok: false, error: 'INVALID_MESSAGE' });
  assert.deepEqual(validatePageMessage(msg({ type: 'requestProof' })), { ok: false, error: 'UNSUPPORTED_OPERATION' });
});

test('write fields are validated strictly', () => {
  assert.deepEqual(validateWriteRequest(w({ expression: 'nodeGrants.me' })), { ok: false, error: 'RESERVED_PATH' });
  assert.deepEqual(validateWriteRequest(w({ expression: 'keys.encryption.x' })), { ok: false, error: 'RESERVED_PATH' });
  assert.deepEqual(validateWriteRequest(w({ expression: 'keychain' })), { ok: false, error: 'RESERVED_PATH' });
  assert.equal(validateWriteRequest(w({ expression: 'keysX.ok' })).ok, true);
  assert.equal(validateWriteRequest(w({ expression: 'a..b' })).ok, false);
  assert.equal(validateWriteRequest(w({ expression: '../x' })).ok, false);
  assert.equal(validateWriteRequest(w({ namespace: 'Owner.Cleaker.me' })).ok, false);
  assert.equal(validateWriteRequest(w({ namespace: 'a/b' })).ok, false);
  assert.equal(validateWriteRequest(w({ expectedHeadHash: null })).ok, true);
  assert.equal(validateWriteRequest(w({ expectedHeadHash: 'x y' })).ok, false);
  assert.equal(validateWriteRequest(w({ value: undefined })).ok, false);
  assert.equal(validateWriteRequest(w({ value: { a: NaN } })).ok, false);
  assert.equal(validateWriteRequest(w({ value: new Date() })).ok, false);
  assert.deepEqual(validateWriteRequest(w({ value: 'x'.repeat(MAX_VALUE_BYTES + 1) })), { ok: false, error: 'VALUE_TOO_LARGE' });
  const { value: _v, ...missing } = w();
  assert.equal(validateWriteRequest(missing).ok, false);
});
