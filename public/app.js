const PAGE_SIZE = 12;
let offset = 0;
let total = 0;
let searchTimer;
const $ = (selector) => document.querySelector(selector);
const apiKey = () => localStorage.getItem('contextshelf-api-key') || '';

async function request(path, options = {}) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(apiKey() ? { 'X-API-Key': apiKey() } : {}), ...options.headers };
  const response = await fetch(path, { ...options, headers });
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try { message = (await response.json()).error || message; } catch {}
    throw new Error(message);
  }
  return response.status === 204 ? null : response.json();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function safeLink(value) {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) ? url.href : '#'; }
  catch { return '#'; }
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
}

function renderItem(item) {
  const tags = item.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
  const content = item.content ? `<p class="item-content">${escapeHtml(item.content)}</p>` : '';
  return `<article class="item-card" data-id="${escapeHtml(item.id)}">
    <div class="item-heading"><div><p class="item-date">${escapeHtml(formatDate(item.createdAt))}</p><h3>${escapeHtml(item.title)}</h3></div><button class="delete-button" type="button" aria-label="Delete ${escapeHtml(item.title)}" title="Delete item">×</button></div>
    <a class="item-link" href="${escapeHtml(safeLink(item.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.url)}</a>
    ${content}${tags ? `<div class="tags">${tags}</div>` : ''}
  </article>`;
}

async function loadItems() {
  const container = $('#items');
  container.innerHTML = '<div class="empty-state">Loading your shelf…</div>';
  try {
    const params = new URLSearchParams({ q: $('#search').value.trim(), limit: String(PAGE_SIZE), offset: String(offset) });
    const result = await request(`/api/items?${params}`);
    total = result.total;
    $('#result-count').textContent = `${total} ${total === 1 ? 'resource' : 'resources'}`;
    $('#page-label').textContent = total ? `${offset + 1}–${Math.min(offset + PAGE_SIZE, total)} of ${total}` : '';
    $('#previous').disabled = offset === 0;
    $('#next').disabled = offset + PAGE_SIZE >= total;
    container.innerHTML = result.items.length ? result.items.map(renderItem).join('') : `<div class="empty-state"><span class="empty-icon">✳</span><h3>${$('#search').value ? 'Nothing matched this search' : 'Your shelf is ready'}</h3><p>${$('#search').value ? 'Try another phrase or clear your search.' : 'Save a page or note to start building your library.'}</p></div>`;
  } catch (error) {
    container.innerHTML = `<div class="empty-state error-state"><h3>Could not load your shelf</h3><p>${escapeHtml(error.message)}. Check the server and your API key in Settings.</p></div>`;
  }
}

$('#item-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const status = $('#form-status');
  button.disabled = true;
  status.textContent = 'Saving…';
  const form = new FormData(event.currentTarget);
  const item = { title: form.get('title'), url: form.get('url'), content: form.get('content'), tags: String(form.get('tags')).split(',').map((tag) => tag.trim()).filter(Boolean) };
  try {
    await request('/api/items', { method: 'POST', body: JSON.stringify(item) });
    event.currentTarget.reset();
    status.textContent = 'Saved. It’s on your shelf.';
    offset = 0;
    await loadItems();
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});

$('#items').addEventListener('click', async (event) => {
  const button = event.target.closest('.delete-button');
  if (!button) return;
  const card = button.closest('[data-id]');
  if (!card || !window.confirm('Delete this saved resource?')) return;
  button.disabled = true;
  try {
    await request(`/api/items/${encodeURIComponent(card.dataset.id)}`, { method: 'DELETE' });
    if (offset > 0 && offset >= total - 1) offset = Math.max(0, offset - PAGE_SIZE);
    await loadItems();
  } catch (error) { window.alert(`Could not delete item: ${error.message}`); button.disabled = false; }
});

$('#search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { offset = 0; loadItems(); }, 180); });
$('#previous').addEventListener('click', () => { offset = Math.max(0, offset - PAGE_SIZE); loadItems(); });
$('#next').addEventListener('click', () => { if (offset + PAGE_SIZE < total) { offset += PAGE_SIZE; loadItems(); } });
$('#settings-toggle').addEventListener('click', () => {
  const panel = $('#settings-panel');
  panel.hidden = !panel.hidden;
  $('#settings-toggle').setAttribute('aria-expanded', String(!panel.hidden));
  if (!panel.hidden) $('#api-key').value = apiKey();
});
$('#save-settings').addEventListener('click', () => {
  const value = $('#api-key').value.trim();
  if (value) localStorage.setItem('contextshelf-api-key', value);
  else localStorage.removeItem('contextshelf-api-key');
  $('#settings-panel').hidden = true;
  $('#settings-toggle').setAttribute('aria-expanded', 'false');
  loadItems();
});

loadItems();
