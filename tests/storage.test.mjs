import assert from 'node:assert/strict';
import test from 'node:test';

async function storage(t, failFirst = false) {
  const connections = [];
  const transactions = [];
  let attempts = 0;
  globalThis.indexedDB = {
    open() {
      const request = {};
      attempts++;
      queueMicrotask(() => {
        if (failFirst && attempts === 1) {
          request.error = new Error('no access');
          request.onerror();
          return;
        }
        request.result = {
          close() { this.closed = true; },
          transaction(store, mode) {
            const tx = {store, mode, objectStore: () => ({
              getAll: () => ({result: []}),
              put: value => ({result: value.id}),
            })};
            transactions.push(tx);
            return tx;
          },
        };
        connections.push(request.result);
        request.onsuccess();
      });
      return request;
    },
  };
  t.after(() => { delete globalThis.indexedDB; });
  const api = await import('../web/core.js?case=' + encodeURIComponent(t.name));
  return { ...api, connections, transactions };
}

test('concurrent opens share one connection and yield to schema changes', async t => {
  const {database, connections} = await storage(t);
  const [a, b] = await Promise.all([database(), database()]);
  assert.equal(connections.length, 1);
  assert.equal(a, b);
  a.onversionchange();
  assert.ok(a.closed);
  const next = await database();
  assert.notEqual(next, a);
  next.onclose();
  assert.notEqual(await database(), next);
});

test('failed opens can be retried', async t => {
  const {database, connections} = await storage(t, true);
  await assert.rejects(database(), /no access/);
  assert.equal(await database(), connections[0]);
});

test('aborted transactions reject even when no request emitted an error', async t => {
  const {photoStore, transactions} = await storage(t);
  const read = photoStore('getAll');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(transactions[0].mode, 'readonly');
  transactions[0].error = new Error('cancelled');
  transactions[0].onabort();
  await assert.rejects(read, /cancelled/);
  const write = photoStore('put', {id: 'photo'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(transactions[1].mode, 'readwrite');
  transactions[1].oncomplete();
  assert.equal(await write, 'photo');
});

test('unknown operations never become writes', async t => {
  const {photoStore, transactions} = await storage(t);
  const invalid = photoStore('remove', {id: 'photo'});
  // Resolve an accidental write, so this regression fails instead of hanging.
  queueMicrotask(() => setImmediate(() => transactions[0]?.oncomplete()));
  await assert.rejects(invalid, /operation/);
  assert.equal(transactions.length, 0);
});
