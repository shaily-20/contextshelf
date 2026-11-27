# ContextShelf

ContextShelf is a private, searchable developer knowledge base for saving useful web pages and selected text for later retrieval by developers and AI tools. It includes a small web dashboard, a Chrome extension, a JSON REST API, and a stateless MCP HTTP endpoint.

## Quick start

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open <http://localhost:3000>. Data is stored in `data/items.json` and survives restarts. The file is created automatically and excluded from version control.

For local development with automatic restarts, run `npm run dev`. Run tests with `npm test`.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATA_FILE` | `data/items.json` | Persistent JSON database path |
| `API_KEY` | unset | Optional API key required for API and MCP requests; send as `X-API-Key` |
| `ALLOWED_ORIGIN` | `*` | CORS origin allowed to call the API |

When `API_KEY` is configured, enter it in the dashboard or Chrome extension settings. Use HTTPS and a strong key when exposing the service beyond localhost. The JSON file is suitable for a single-instance, low-volume installation; back it up regularly.

## Dashboard

The dashboard lets you create, search, browse, and delete saved context. Search matches title, URL, notes, and tags. The page size and search query are reflected in the API request; no external frontend build is required.

## REST API

All item endpoints accept and return JSON. Items have `id`, `title`, `url`, `content`, `tags`, `createdAt`, and `updatedAt` fields. Titles and HTTP(S) URLs are required. Tags are optional.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `POST` | `/api/items` | Create an item |
| `GET` | `/api/items?q=javascript&limit=25&offset=0` | Search and paginate |
| `GET` | `/api/items/:id` | Get one item |
| `PATCH` | `/api/items/:id` | Update supplied fields |
| `DELETE` | `/api/items/:id` | Delete an item |

The list endpoint returns `{ "items": [], "total": 0, "limit": 25, "offset": 0 }`. For create, send for example:

```json
{
  "title": "Fetch API",
  "url": "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API",
  "content": "Notes or selected text",
  "tags": ["javascript", "web"]
}
```

## MCP server

`POST /mcp` implements stateless JSON-RPC MCP initialization and tools. Available tools:

- `search_context` — find matching saved pages and notes.
- `save_context` — save a page or note.
- `delete_context` — delete an item by ID.

Configure an MCP client to use `http://localhost:3000/mcp` as a Streamable HTTP endpoint. Include `X-API-Key` in the client headers if `API_KEY` is enabled. Keep the service private: the tools can read and modify your saved knowledge.

## Chrome extension

1. Start the server.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select `extension/`.
4. Open a page, select useful text if desired, click the extension, then save. An optional API key can be set in the popup.

The extension requests the active tab context only after the user opens the popup. Browser-internal pages cannot be captured; copy the URL into the dashboard instead.

## Docker

```bash
docker compose up --build
```

The Compose setup persists records in the local `data/` directory. Set `API_KEY` in your environment before exposing the service to other machines.

## Privacy and deployment notes

This version is intended for a trusted local machine or a private network behind HTTPS and authentication. The optional API key is a single shared secret, not multi-user authentication. Use a protected volume for the data file and backups. For multiple users, concurrent server instances, or large collections, replace the JSON store with a transactional database and add user-scoped authorization.
