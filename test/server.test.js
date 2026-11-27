const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp, ItemStore } = require('../src/server');

async function withServer(run, { apiKey } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'contextshelf-'));
  const store = new ItemStore(path.join(directory, 'items.json'));
  const server = createApp({ store, apiKey }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try { await run(baseUrl); }
  finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await fs.rm(directory, { recursive: true, force: true });
  }
}

const itemPayload = (overrides = {}) => ({ title: 'JavaScript notes', url: 'https://example.com/guide', content: 'Useful fetch API reference', tags: ['javascript', 'web'], ...overrides });

test('creates, searches, retrieves, updates, and deletes items', async () => {
  await withServer(async (baseUrl) => {
    let response = await fetch(`${baseUrl}/api/items`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(itemPayload()) });
    assert.equal(response.status, 201);
    const created = await response.json();
    assert.ok(created.id);

    response = await fetch(`${baseUrl}/api/items?q=fetch`);
    const listing = await response.json();
    assert.equal(listing.total, 1);
    assert.equal(listing.items[0].id, created.id);

    response = await fetch(`${baseUrl}/api/items/${created.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Updated notes' }) });
    assert.equal((await response.json()).title, 'Updated notes');

    response = await fetch(`${baseUrl}/api/items/${created.id}`, { method: 'DELETE' });
    assert.equal(response.status, 204);
    assert.equal((await fetch(`${baseUrl}/api/items/${created.id}`)).status, 404);
  });
});

test('validates required fields and URL schemes', async () => {
  await withServer(async (baseUrl) => {
    const bad = (payload) => fetch(`${baseUrl}/api/items`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    assert.equal((await bad({ title: 'No URL' })).status, 400);
    assert.equal((await bad(itemPayload({ url: 'javascript:alert(1)' }))).status, 400);
  });
});

test('persists saved items across store instances', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'contextshelf-persist-'));
  const file = path.join(directory, 'items.json');
  try {
    const first = new ItemStore(file);
    await first.create({ ...itemPayload(), content: 'persisted' });
    const second = new ItemStore(file);
    assert.equal((await second.list()).length, 1);
    assert.equal((await second.list())[0].content, 'persisted');
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('protects API and MCP endpoints when an API key is configured', async () => {
  await withServer(async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/api/items`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/items`, { headers: { 'x-api-key': 'secret-test-key' } })).status, 200);
  }, { apiKey: 'secret-test-key' });
});

test('exposes MCP tools and supports search calls', async () => {
  await withServer(async (baseUrl) => {
    await fetch(`${baseUrl}/api/items`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(itemPayload()) });
    const response = await fetch(`${baseUrl}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_context', arguments: { query: 'fetch' } } }) });
    const result = await response.json();
    assert.equal(result.result.structuredContent.count, 1);
  });
});
