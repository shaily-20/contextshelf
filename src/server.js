const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const app = express();
const port = process.env.PORT || 3000;

app.use(helmet());
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || true }));
app.use(express.json({ limit: '1mb' }));

const items = new Map();

function normalizeText(value) {
  return String(value || '').trim();
}

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.post('/api/items', (request, response) => {
  const title = normalizeText(request.body.title);
  const url = normalizeText(request.body.url);
  const content = normalizeText(request.body.content);

  if (!title || !url) {
    return response.status(400).json({ error: 'title and url are required' });
  }

  const item = {
    id: crypto.randomUUID(),
    title,
    url,
    content,
    tags: Array.isArray(request.body.tags)
      ? request.body.tags.map(normalizeText).filter(Boolean)
      : [],
    createdAt: new Date().toISOString()
  };

  items.set(item.id, item);
  response.status(201).json(item);
});

app.get('/api/items', (request, response) => {
  const query = normalizeText(request.query.q).toLowerCase();
  let results = Array.from(items.values()).sort(
    (left, right) => right.createdAt.localeCompare(left.createdAt)
  );

  if (query) {
    results = results.filter((item) =>
      [item.title, item.url, item.content, item.tags.join(' ')]
        .join(' ') 
        .toLowerCase()
        .includes(query)
    );
  }

  response.json(results);
});

app.delete('/api/items/:id', (request, response) => {
  if (!items.has(request.params.id)) {
    return response.status(404).json({ error: 'Item not found' });
  }

  items.delete(request.params.id);
  response.status(204).send();
});

app.listen(port, () => {
  console.log(`ContextShelf API listening on http://localhost:${port}`);
});
