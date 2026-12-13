import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../web/sw.js', import.meta.url), 'utf8');
const scope = 'https://example.test/safelease-releases/web/';
const url = path => new URL(path, scope).href;

function worker() {
  const handlers = {};
  const stores = new Map();
  const key = request => typeof request === 'string' ? url(request) : request.url;
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name),
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        async addAll(requests) {
          for (const request of requests) entries.set(key(request), new Response(key(request)));
        },
        async match(request) { return entries.get(key(request))?.clone(); },
        async put(request, response) { entries.set(key(request), response); },
      };
    },
    async match(request) {
      for (const entries of stores.values()) {
        if (entries.has(key(request))) return entries.get(key(request)).clone();
      }
    },
  };
  const self = {
    registration: {scope}, clients: {claim() {}}, skipWaiting() {},
    addEventListener(type, handler) { handlers[type] = handler; },
  };
  const context = {self, caches, URL, Request, Response, location: new URL(scope),
    fetch: async () => { throw new Error('offline'); }};
  vm.runInNewContext(source, context);
  async function dispatch(type, path = './', options = {}) {
    const pending = [];
    let result;
    handlers[type]({
      request: {url: url(path), method: 'GET', mode: 'cors', headers: new Headers(), ...options},
      waitUntil(promise) { pending.push(promise); },
      respondWith(promise) { result = promise; },
    });
    const response = await result;
    await Promise.all(pending);
    return response;
  }
  return {context, stores, dispatch};
}

test('activation removes only obsolete caches for this installation', async () => {
  const {stores, dispatch} = worker();
  await dispatch('install');
  const [current] = stores.keys();
  const keep = ['portfolio', 'safelease-exports', 'safelease-shell:https://example.test/other/:v1'];
  for (const name of [...keep, 'safelease-v1.3.0', 'safelease-shell:' + scope + ':v0']) {
    stores.set(name, new Map());
  }
  await dispatch('activate');
  assert.deepEqual([...stores.keys()].sort(), [current, ...keep].sort());
});

test('only the application shell is intercepted, never arbitrary downloads or parameterised resources', async () => {
  const {dispatch} = worker();
  for (const path of ['../app/version.apk', '/other/', 'records.json', 'app.js?user=1', 'https://else.test/']) {
    assert.equal(await dispatch('fetch', path), undefined, path);
  }
  assert.equal(await dispatch('fetch', './', {method: 'POST'}), undefined);
  assert.equal(await dispatch('fetch', 'app.js', {headers: new Headers({Range: 'bytes=1-'})}), undefined);
});

test('offline navigation ignores private parameters and never reads a sibling cache', async () => {
  const {context, dispatch, stores} = worker();
  const sibling = await context.caches.open('sibling');
  await sibling.put('./index.html', new Response('unrelated'));
  await sibling.put('./app.js', new Response('unrelated'));
  await dispatch('install');
  const response = await dispatch('fetch', './?source=trip', {mode: 'navigate'});
  assert.equal(await response.text(), url('index.html'));
  assert.equal(await (await dispatch('fetch', 'app.js')).text(), url('app.js'));
  for (const store of stores.values()) assert.ok([...store.keys()].every(key => !key.includes('?')));
});

test('successful updates survive offline, query responses and errors do not replace the shell', async () => {
  const {context, dispatch, stores} = worker();
  await dispatch('install');
  context.fetch = async () => new Response('updated');
  assert.equal(await (await dispatch('fetch', 'app.js')).text(), 'updated');
  const offline = context.fetch = async () => { throw new Error('offline'); };
  assert.equal(await (await dispatch('fetch', 'app.js')).text(), 'updated');
  context.fetch = async () => new Response('private');
  await dispatch('fetch', './?token=1', {mode: 'navigate'});
  context.fetch = async () => new Response('failure', {status: 500});
  await dispatch('fetch', 'app.js');
  context.fetch = offline;
  assert.equal(await (await dispatch('fetch', 'app.js')).text(), 'updated');
  for (const store of stores.values()) assert.ok([...store.keys()].every(key => !key.includes('?')));
});

test('storage write failure does not discard a working network response', async () => {
  const {context, dispatch} = worker();
  context.fetch = async () => new Response('online');
  context.caches.open = async () => { throw new Error('quota exceeded'); };
  assert.equal(await (await dispatch('fetch', 'core.js')).text(), 'online');
});
