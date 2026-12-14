import test from 'node:test';
import assert from 'node:assert/strict';
import { GRANT_TTL_MS, pathAllowed, siteGrantId, siteGrantRecord, siteNodePath, siteSlug, slugOfGrant } from '../../src/site';
import { addConnection, findConnection, setSiteGrant } from '../../src/connections';
import { validGrantId, validateWriteRequest } from '../../src/protocol';
import { memoryKV } from '../../src/kv';

test('the slug writes every dot as __DOT__ (website.com -> website__DOT__com)', () => {
  assert.equal(siteSlug('https://website.com'), 'website__DOT__com');
  assert.equal(siteSlug('https://www.example.co.uk'), 'www__DOT__example__DOT__co__DOT__uk');
  assert.equal(siteNodePath(siteSlug('https://website.com')!), 'apps.website__DOT__com');
  assert.equal(siteSlug('https://website.com:8443'), 'website__DOT__com__COLON__8443');
  assert.equal(siteSlug('http://localhost:5173'), '__HTTP__localhost__COLON__5173');
  assert.equal(siteSlug('http://localhost:7400'), '__HTTP__localhost__COLON__7400');
  assert.match(siteSlug('http://127.0.0.1:7400')!, /^__HTTP__127__DOT__0__DOT__0__D_[0-9a-f]{12}$/); // too long for a grant id: cut + hash
});

test('the slug is deterministic, one segment, and different origins never share one', () => {
  const origins = ['https://a.com', 'http://a.com', 'https://a.com:444', 'https://b.com', 'https://a-b.com', 'https://a.b.com', 'http://localhost:1', 'http://localhost:2'];
  const slugs = origins.map((o) => siteSlug(o)!);
  assert.equal(new Set(slugs).size, origins.length);
  for (const s of slugs) assert.match(s, /^[A-Za-z0-9_-]{1,64}$/);
  assert.equal(siteSlug('https://a.com'), siteSlug('https://a.com'));
  assert.equal(siteSlug('https://a.com/path'), null); // an origin, not a URL
  assert.equal(siteSlug('chrome://extensions'), null);
  assert.equal(siteSlug('nonsense'), null);
});

test('a very long host is cut and ends in a hash of its origin; the grant id always fits the monad\'s 64', () => {
  const long = 'https://' + 'sub.'.repeat(12) + 'example.com';
  const dev = 'cleaker-ext-juozm7kk';
  const id = siteGrantId(dev, long)!;
  assert.ok(id.length <= 64 && validGrantId(id), id);
  assert.notEqual(siteGrantId(dev, long), siteGrantId(dev, long.replace('example', 'exampLe'.toLowerCase() + 'x')));
  assert.equal(siteGrantId(dev, 'https://website.com'), dev + '-website__DOT__com');
  assert.equal(slugOfGrant(dev, dev + '-website__DOT__com'), 'website__DOT__com');
});

test('a page of the site may write apps.<slug> and below, nothing else', () => {
  const slug = siteSlug('https://website.com')!;
  const ok = ['apps.website__DOT__com', 'apps.website__DOT__com.notes', 'apps.website__DOT__com.a.b.c'];
  const bad = ['apps', 'apps.other__DOT__com.x', 'apps.website__DOT__comX', 'apps.website__DOT__com/x', 'apps.website__DOT__com..x', 'apps.website__DOT__com[x]', 'apps.website__DOT__com x',
    'notes.x', 'apps.website.com', 'nodeGrants.x', 'keys.x', 'keychain.x', 'apps/website__DOT__com', '', 'apps.website__DOT__com.', 'Apps.website__DOT__com'];
  for (const e of ok) assert.equal(pathAllowed(e, slug), true, e);
  for (const e of bad) assert.equal(pathAllowed(e, slug), false, e);
});

test('the grant record is scoped, has an expiry, and never covers the whole tree', () => {
  const r = siteGrantRecord('PUB', 'https://website.com', siteSlug('https://website.com')!, 123);
  assert.deepEqual({ ...r, label: undefined }, { executorPublicKey: 'PUB', nodePath: 'apps.website__DOT__com', operations: ['write'], expiresAt: 123, label: undefined });
  assert.notEqual(r.nodePath, '');
  assert.equal(GRANT_TTL_MS, 30 * 24 * 3600 * 1000);
  // what the monad's checkGrantRecordWrite and the extension's own request validation accept as a path
  assert.equal(validateWriteRequest({ namespace: 'a.b', expression: 'apps.website__DOT__com.x', value: 1, expectedHeadHash: null }).ok, true);
});

test('the connection keeps its own grant (and nothing about a secret)', async () => {
  const kv = memoryKV();
  await addConnection(kv, 'https://a.com', 1);
  assert.equal((await findConnection(kv, 'https://a.com'))!.grant, null);
  const grant = { id: 'dev-a__DOT__com', slug: 'a__DOT__com', nodePath: 'apps.a__DOT__com', expiresAt: 5, namespace: 'ana.x.me' };
  await setSiteGrant(kv, 'https://a.com', grant);
  assert.deepEqual((await findConnection(kv, 'https://a.com'))!.grant, grant);
  await setSiteGrant(kv, 'https://a.com', null);
  assert.equal((await findConnection(kv, 'https://a.com'))!.grant, null);
});
