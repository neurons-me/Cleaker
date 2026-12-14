import test from 'node:test';
import assert from 'node:assert/strict';
import { originOf, patternFor, scriptIdFor, senderOrigin } from '../../src/origins';
import { addConnection, findConnection, listConnections, removeConnection, setRevealIdentity } from '../../src/connections';
import { memoryKV } from '../../src/kv';

test('one exact origin per cleak, http(s) only', () => {
  assert.equal(originOf('https://example.com/a/b?c#d'), 'https://example.com');
  assert.equal(originOf('http://localhost:5173/x'), 'http://localhost:5173');
  assert.equal(originOf('chrome://extensions'), null);
  assert.equal(originOf('file:///etc/passwd'), null);
  assert.equal(originOf('javascript:alert(1)'), null);
  assert.equal(originOf('https://*.example.com/'), null);
  assert.equal(patternFor('https://example.com'), 'https://example.com/*');
  assert.equal(patternFor('http://localhost:5173'), 'http://localhost:5173/*');
  assert.throws(() => patternFor('https://example.com/path'));
  assert.throws(() => patternFor('<all_urls>'));
  assert.notEqual(scriptIdFor('http://a.b'), scriptIdFor('https://a.b'));
  assert.match(scriptIdFor('https://a.b'), /^cm-[0-9a-f]+$/);
});

test('the sender origin is the browser-reported one', () => {
  assert.equal(senderOrigin({ origin: 'https://site.example', url: 'https://other.example/x' }), 'https://site.example');
  assert.equal(senderOrigin({ url: 'https://site.example/page' }), 'https://site.example');
  assert.equal(senderOrigin({ origin: 'chrome-extension://abc' }), null);
  assert.equal(senderOrigin(undefined), null);
});

test('connections: a list; add is idempotent; reveal is off by default; remove drops it', async () => {
  const kv = memoryKV();
  assert.deepEqual(await listConnections(kv), []);
  await addConnection(kv, 'https://a.example', 1);
  await addConnection(kv, 'https://a.example', 2);
  await addConnection(kv, 'https://b.example', 3);
  assert.equal((await listConnections(kv)).length, 2);
  assert.equal((await findConnection(kv, 'https://a.example'))?.revealIdentity, false);
  assert.equal(await findConnection(kv, 'https://c.example'), null);
  assert.equal(await findConnection(kv, null), null);
  await setRevealIdentity(kv, 'https://a.example', true);
  assert.equal((await findConnection(kv, 'https://a.example'))?.revealIdentity, true);
  await removeConnection(kv, 'https://a.example');
  assert.deepEqual((await listConnections(kv)).map((c) => c.origin), ['https://b.example']);
});
