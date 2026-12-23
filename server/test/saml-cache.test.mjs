import assert from 'node:assert/strict';
import test from 'node:test';
import { createSamlClient } from '../src/saml/service.ts';
import { MemoryStorage } from '../src/storage/memory.ts';
import { SqliteStorage } from '../src/storage/sqlite.ts';

const env = {
  SAML_ENTRY_POINT: 'https://idp.example.com/login',
  SAML_CALLBACK_URL: 'https://sp.example.com/api/saml/callback',
  SAML_ISSUER: 'https://sp.example.com',
  SAML_IDP_CERT: 'test',
};

for (const Storage of [MemoryStorage, SqliteStorage]) {
  test(`${Storage.name} consumes a request only once across SAML clients`, async () => {
    const storage = new Storage(':memory:');
    storage.migrate?.();
    const first = createSamlClient(env, storage).cacheProvider;
    const second = createSamlClient(env, storage).cacheProvider;
    await first.saveAsync('request', 'instant');
    const results = await Promise.all([first.consumeAsync('request'), second.consumeAsync('request')]);
    assert.deepEqual(results.sort(), ['instant', null]);
    assert.equal(await first.getAsync('request'), null);
  });

  test(`${Storage.name} remembers each assertion until its expiry`, async () => {
    const storage = new Storage(':memory:');
    storage.migrate?.();
    const client = createSamlClient(env, storage);
    assert.equal(client.options.rejectReplayedAssertions, true);
    const cache = client.cacheProvider;
    const expires = Date.now() + 60_000;
    const save = () => cache.saveIfAbsentAsync('assertion', 'instant', expires);
    assert.deepEqual((await Promise.all([save(), save()])).sort(), [false, true]);
    assert.equal(await cache.saveIfAbsentAsync('old', 'expired', Date.now() - 1), true);
    assert.equal(await cache.getAsync('old'), null);
    assert.equal(await cache.saveIfAbsentAsync('old', 'fresh', expires), true);
    assert.equal(await cache.getAsync('old'), 'fresh');
  });
}
