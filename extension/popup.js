const API_URL = 'http://localhost:3000/api/items';
const $ = (selector) => document.querySelector(selector);
const status = $('#status');
const button = $('#save');
let context;

async function getPageContext(tab) {
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) throw new Error('Open a regular web page to save it.');
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => ({ title: document.title, url: window.location.href, selectedText: window.getSelection()?.toString().trim() || '' })
  });
  if (!results?.[0]?.result) throw new Error('Could not read this page. Try another tab.');
  return results[0].result;
}

async function initialize() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  context = await getPageContext(tab);
  $('#title').value = context.title || '';
  $('#content').value = context.selectedText || '';
  const settings = await chrome.storage.local.get(['contextshelfApiKey']);
  $('#api-key').value = settings.contextshelfApiKey || '';
}

$('#save').addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Saving…';
  status.className = '';
  try {
    const apiKey = $('#api-key').value.trim();
    await chrome.storage.local.set({ contextshelfApiKey: apiKey });
    const item = {
      title: $('#title').value.trim(), url: context.url, content: $('#content').value.trim(),
      tags: $('#tags').value.split(',').map((tag) => tag.trim()).filter(Boolean)
    };
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { 'X-API-Key': apiKey } : {}) },
      body: JSON.stringify(item)
    });
    if (!response.ok) {
      let message = response.statusText;
      try { message = (await response.json()).error || message; } catch {}
      throw new Error(message);
    }
    status.textContent = 'Saved to your ContextShelf.';
    status.className = 'success';
  } catch (error) {
    status.textContent = error.message || 'Could not save this page.';
    status.className = 'error';
  } finally { button.disabled = false; }
});

initialize().catch((error) => {
  status.textContent = error.message || 'Could not read the active tab.';
  status.className = 'error';
  button.disabled = true;
});
