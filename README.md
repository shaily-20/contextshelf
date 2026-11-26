# ContextShelf

ContextShelf is a private, searchable developer knowledge base for saving useful web pages and selected text for later retrieval by developers and AI tools.

## MVP features

- Save a title, URL, notes, and tags
- Search saved items by title, URL, content, or tag
- Delete saved items
- Save the active page or selected text through a Chrome extension

## Run the API

```bash
npm install
npm start
```

The API runs at `http://localhost:3000`.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `POST` | `/api/items` | Create a saved item |
| `GET` | `/api/items?q=javascript` | List or search saved items |
| `DELETE` | `/api/items/:id` | Delete a saved item |

Saved items are held in memory for the prototype. Restarting the server clears them.

## Load the Chrome extension

1. Run `npm start`.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked**.
5. Select the `extension` directory.

## Next milestones

- Add PostgreSQL persistence
- Add authentication
- Add pagination and source metadata
- Add semantic search
- Add an MCP server for AI tools
