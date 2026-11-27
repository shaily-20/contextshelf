const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, timingSafeEqual } = require('node:crypto');

const DEFAULT_DATA_FILE = path.join(__dirname, '..', 'data', 'items.json');

class ItemStore {
  constructor(filePath = process.env.DATA_FILE || DEFAULT_DATA_FILE) {
    this.filePath = filePath;
    this.items = new Map();
    this.writeQueue = Promise.resolve();
    this.ready = this.load();
  }

  async load() {
    try {
      const contents = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(contents);
      if (!Array.isArray(parsed)) throw new Error('Stored items must be an array');
      for (const item of parsed) {
        if (item && typeof item.id === 'string') this.items.set(item.id, item);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  async persist() {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    await fs.writeFile(temporaryPath, `${JSON.stringify([...this.items.values()], null, 2)}\n`, { mode: 0o600 });
    await fs.rename(temporaryPath, this.filePath);
  }

  async mutate(operation) {
    await this.ready;
    const result = this.writeQueue.then(async () => {
      const value = operation();
      await this.persist();
      return value;
    });
    this.writeQueue = result.catch(() => {});
    return result;
  }

  async list() {
    await this.ready;
    return [...this.items.values()];
  }

  async get(id) {
    await this.ready;
    return this.items.get(id) || null;
  }

  create(values) {
    return this.mutate(() => {
      const now = new Date().toISOString();
      const item = { id: randomUUID(), ...values, createdAt: now, updatedAt: now };
      this.items.set(item.id, item);
      return item;
    });
  }

  update(id, values) {
    return this.mutate(() => {
      const existing = this.items.get(id);
      if (!existing) return null;
      const item = { ...existing, ...values, id, updatedAt: new Date().toISOString() };
      this.items.set(id, item);
      return item;
    });
  }

  remove(id) {
    return this.mutate(() => {
      const existed = this.items.delete(id);
      return existed;
    });
  }
}

function cleanString(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function cleanTags(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  return [...new Set(value.map((tag) => cleanString(tag, 50)).filter(Boolean))].slice(0, 30);
}

function validateItem(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object' };
  }
  const values = {};
  if (!partial || Object.hasOwn(body, 'title')) {
    values.title = cleanString(body.title, 300);
    if (!values.title) return { error: 'title is required' };
  }
  if (!partial || Object.hasOwn(body, 'url')) {
    values.url = cleanString(body.url, 2048);
    if (!values.url) return { error: 'url is required' };
    try {
      const parsed = new URL(values.url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
    } catch {
      return { error: 'url must be a valid http or https URL' };
    }
  }
  if (!partial || Object.hasOwn(body, 'content')) values.content = cleanString(body.content, 100000);
  if (!partial || Object.hasOwn(body, 'tags')) {
    values.tags = cleanTags(body.tags);
    if (!values.tags) return { error: 'tags must be an array of strings' };
    if (body.tags.some((tag) => typeof tag !== 'string')) return { error: 'tags must contain only strings' };
  }
  return { values };
}

const MCP_TOOLS = [
  { name: 'search_context', description: 'Search saved ContextShelf pages by title, URL, notes, or tags.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Text to search for.' }, limit: { type: 'integer', minimum: 1, maximum: 100 } }, required: ['query'] } },
  { name: 'save_context', description: 'Save a web page or developer note to ContextShelf.', inputSchema: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' }, content: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['title', 'url'] } },
  { name: 'delete_context', description: 'Delete a saved ContextShelf item by ID.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } }
];

function createApp({ store = new ItemStore(), apiKey = process.env.API_KEY } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { ...helmet.contentSecurityPolicy.getDefaultDirectives(), 'script-src': ["'self'"], 'style-src': ["'self'"] } } }));
  app.use(cors({ origin: process.env.ALLOWED_ORIGIN || true, allowedHeaders: ['Content-Type', 'X-API-Key'] }));
  app.use(express.json({ limit: '1mb' }));

  app.use(['/api', '/mcp'], (request, response, next) => {
    if (!apiKey || (request.path === '/health' && request.baseUrl === '/api')) return next();
    const supplied = Buffer.from(request.get('x-api-key') || '');
    const expected = Buffer.from(apiKey);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return response.status(401).json({ error: 'A valid X-API-Key header is required' });
    }
    return next();
  });

  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));

  app.post('/api/items', async (request, response, next) => {
    try {
      const validation = validateItem(request.body);
      if (validation.error) return response.status(400).json({ error: validation.error });
      return response.status(201).json(await store.create(validation.values));
    } catch (error) { return next(error); }
  });

  app.get('/api/items', async (request, response, next) => {
    try {
      const query = cleanString(request.query.q, 500).toLowerCase();
      const tag = cleanString(request.query.tag, 50).toLowerCase();
      const limit = Math.min(100, Math.max(1, Number.parseInt(request.query.limit, 10) || 25));
      const offset = Math.max(0, Number.parseInt(request.query.offset, 10) || 0);
      const matched = (await store.list()).filter((item) => {
        const queryMatch = !query || [item.title, item.url, item.content, item.tags.join(' ')].join(' ').toLowerCase().includes(query);
        const tagMatch = !tag || item.tags.some((itemTag) => itemTag.toLowerCase() === tag);
        return queryMatch && tagMatch;
      }).sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      return response.json({ items: matched.slice(offset, offset + limit), total: matched.length, limit, offset });
    } catch (error) { return next(error); }
  });

  app.get('/api/items/:id', async (request, response, next) => {
    try {
      const item = await store.get(request.params.id);
      return item ? response.json(item) : response.status(404).json({ error: 'Item not found' });
    } catch (error) { return next(error); }
  });

  app.patch('/api/items/:id', async (request, response, next) => {
    try {
      const validation = validateItem(request.body, true);
      if (validation.error) return response.status(400).json({ error: validation.error });
      const item = await store.update(request.params.id, validation.values);
      return item ? response.json(item) : response.status(404).json({ error: 'Item not found' });
    } catch (error) { return next(error); }
  });

  app.delete('/api/items/:id', async (request, response, next) => {
    try {
      if (!await store.remove(request.params.id)) return response.status(404).json({ error: 'Item not found' });
      return response.status(204).send();
    } catch (error) { return next(error); }
  });

  app.post('/mcp', async (request, response) => {
    const rpc = request.body;
    if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
      return response.status(400).json({ jsonrpc: '2.0', id: rpc?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC request' } });
    }
    if (rpc.method.startsWith('notifications/')) return response.status(202).end();
    const reply = (result) => response.json({ jsonrpc: '2.0', id: rpc.id ?? null, result });
    const fail = (code, message) => response.json({ jsonrpc: '2.0', id: rpc.id ?? null, error: { code, message } });
    try {
      if (rpc.method === 'initialize') {
        return reply({ protocolVersion: rpc.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'contextshelf', version: '1.0.0' } });
      }
      if (rpc.method === 'ping') return reply({});
      if (rpc.method === 'tools/list') return reply({ tools: MCP_TOOLS });
      if (rpc.method !== 'tools/call') return fail(-32601, `Method not found: ${rpc.method}`);
      const { name, arguments: args = {} } = rpc.params || {};
      let result;
      if (name === 'search_context') {
        const query = cleanString(args.query, 500).toLowerCase();
        const limit = Math.min(100, Math.max(1, Number.parseInt(args.limit, 10) || 25));
        const found = (await store.list()).filter((item) => [item.title, item.url, item.content, item.tags.join(' ')].join(' ').toLowerCase().includes(query)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
        result = { items: found, count: found.length };
      } else if (name === 'save_context') {
        const validation = validateItem(args);
        if (validation.error) return reply({ isError: true, content: [{ type: 'text', text: validation.error }] });
        result = await store.create(validation.values);
      } else if (name === 'delete_context') {
        if (!args.id || !await store.remove(String(args.id))) return reply({ isError: true, content: [{ type: 'text', text: 'Item not found' }] });
        result = { deleted: true, id: String(args.id) };
      } else return fail(-32602, `Unknown tool: ${name}`);
      return reply({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result });
    } catch (error) {
      return fail(-32603, 'Internal error');
    }
  });

  app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
  app.use((error, _request, response, _next) => {
    if (error instanceof SyntaxError && 'body' in error) return response.status(400).json({ error: 'Invalid JSON body' });
    console.error(error);
    return response.status(500).json({ error: 'Internal server error' });
  });
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => console.log(`ContextShelf listening on http://localhost:${port}`));
}

module.exports = { createApp, ItemStore, validateItem };
